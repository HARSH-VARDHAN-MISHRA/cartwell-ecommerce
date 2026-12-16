import hashlib
import hmac
import json
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import F, Q
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.generics import get_object_or_404
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.catalog.stock import change_stock
from apps.core.errors import ApiError
from apps.core.lists import filter_dates, page_of, paginate, read_query
from apps.core.retry import is_temporary
from apps.core.roles import allow_roles
from apps.orders.models import Order
from apps.orders.serializers import OrderSerializer
from apps.orders.views import ORDERS

from .gateway import get_gateway, sign
from .models import Payment, WebhookEvent
from .results import apply_payment_result, sync_payment
from .serializers import (
    CheckoutDataSerializer,
    PaymentQuery,
    PaymentSerializer,
    SimulatorResultSerializer,
    SimulatorSerializer,
    VerifySerializer,
    WebhookEventSerializer,
    WebhookQuery,
)
from .tasks import process_webhook


@extend_schema(tags=["Payments"], request=None, responses=CheckoutDataSerializer)
@api_view(["POST"])
@allow_roles("customer")
def order_pay(request, order_id):
    """Start a payment, or try again after one failed or the order expired."""
    with transaction.atomic():
        order = get_object_or_404(
            Order.objects.select_for_update().filter(customer=request.user), id=order_id
        )
        payment = order.payments.filter(status__in=Payment.OPEN).first()
        now = timezone.now()
        new_deadline = now + timedelta(minutes=settings.ORDER_HOLD_MINUTES)

        # Money may already be on its way. A second payment now could charge them twice.
        if payment and payment.status == Payment.Status.PENDING:
            raise ApiError(409, "We are still confirming your last payment. Please wait a moment.")

        if order.status == Order.Status.PENDING_PAYMENT:
            if order.expires_at < now:  # late, but the stock is still held
                order.expires_at = new_deadline
                order.save(update_fields=["expires_at", "updated_at"])
        elif order.status in (Order.Status.PAYMENT_FAILED, Order.Status.EXPIRED):
            # "Pay again": the stock was given back, so take it again. This can be refused.
            changes = {item.product_id: -item.quantity for item in order.items.all()}
            change_stock(changes, f"{order.number} is paid again", actor=request.user, order=order)
            order.status = Order.Status.PENDING_PAYMENT
            order.stock_held = True
            order.expires_at = new_deadline
            order.save(update_fields=["status", "stock_held", "expires_at", "updated_at"])
        else:
            raise ApiError(409, f"This order is {order.get_status_display().lower()}, so it cannot be paid.")

        if not payment:
            payment = Payment.objects.create(order=order, amount=order.total)

    # The transaction is closed. Only now talk to Razorpay.
    gateway = get_gateway()
    if not payment.razorpay_order_id:
        try:
            razorpay_order_id = gateway.create_order(payment)
        except Exception as error:
            if not is_temporary(error):
                raise
            message = "The payment service is not answering. Please try again in a moment."
            raise ApiError(503, message) from error
        # Save it only if it is still empty. If another request was faster, use that one.
        Payment.objects.filter(id=payment.id, razorpay_order_id=None).update(
            razorpay_order_id=razorpay_order_id
        )
        payment.refresh_from_db()

    return Response(
        {
            "key_id": gateway.key_id,
            "razorpay_order_id": payment.razorpay_order_id,
            "amount": payment.paise,
            "currency": payment.currency,
            "seconds_left": max(1, int((order.expires_at - timezone.now()).total_seconds())),
            "simulator": settings.PAYMENT_SIMULATOR,
        }
    )


@extend_schema(tags=["Payments"], request=VerifySerializer, responses=OrderSerializer)
@api_view(["POST"])
@allow_roles("customer")
def order_verify(request, order_id):
    """The browser says it is paid. Check the signature, then ask Razorpay itself."""
    form = VerifySerializer(data=request.data)
    form.is_valid(raise_exception=True)
    data = form.validated_data
    payment = get_object_or_404(
        Payment, order=order_id, order__customer=request.user, razorpay_order_id=data["razorpay_order_id"]
    )

    # 1. The signature proves that this payment belongs to this Razorpay order.
    gateway = get_gateway()
    expected = sign(gateway.secret, f"{payment.razorpay_order_id}|{data['razorpay_payment_id']}")
    if not hmac.compare_digest(expected, data["razorpay_signature"]):
        raise ApiError(400, "We could not verify this payment. If money left your account, contact us.")

    # 2. Ask Razorpay for the real status and amount. If it does not answer, the webhook
    #    or the background check finishes this, so the order is simply still waiting.
    try:
        apply_payment_result(payment.id, gateway.fetch_payment(data["razorpay_payment_id"]))
    except Exception as error:
        if not is_temporary(error):
            raise
    return Response(OrderSerializer(ORDERS.get(id=order_id)).data)


@extend_schema(tags=["Payments"], request=None, responses=OrderSerializer)
@api_view(["POST"])
@allow_roles("customer")
def order_refresh_payment(request, order_id):
    """For a late or lost webhook: ask Razorpay now."""
    order = get_object_or_404(Order, id=order_id, customer=request.user)
    payment = order.payments.first()  # the newest one
    if payment and payment.status in (*Payment.OPEN, Payment.Status.FAILED):
        try:
            sync_payment(payment)
        except Exception as error:
            if not is_temporary(error):
                raise
    return Response(OrderSerializer(ORDERS.get(id=order_id)).data)


@extend_schema(
    tags=["Payments"],
    request=OpenApiTypes.OBJECT,
    responses={200: OpenApiTypes.OBJECT},
    parameters=[
        OpenApiParameter("X-Razorpay-Signature", str, OpenApiParameter.HEADER, required=True),
        OpenApiParameter("X-Razorpay-Event-Id", str, OpenApiParameter.HEADER),
    ],
)
@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def webhook(request):
    """Called by Razorpay. Saves the event, answers at once, and does the work in the background."""
    # 1. Check the signature on the raw body, before reading it. An empty secret would
    #    make every signature easy to fake, so that is refused too.
    secret = settings.RAZORPAY_WEBHOOK_SECRET
    signature = request.headers.get("X-Razorpay-Signature", "")
    if not secret or not hmac.compare_digest(sign(secret, request.body).encode(), signature.encode()):
        raise ApiError(400, "The signature is not valid.")
    try:
        payload = json.loads(request.body)
        event_type = str(payload["event"])[:60]
    except (ValueError, KeyError, TypeError) as error:
        raise ApiError(400, "The event could not be read.") from error

    # 2. Save it. Razorpay repeats events, and the unique id makes a repeat easy to see.
    event_id = request.headers.get("X-Razorpay-Event-Id") or hashlib.sha256(request.body).hexdigest()
    with transaction.atomic():
        event, is_new = WebhookEvent.objects.get_or_create(
            event_id=event_id[:100], defaults={"event_type": event_type, "payload": payload}
        )
        if not is_new:
            WebhookEvent.objects.filter(id=event.id).update(deliveries=F("deliveries") + 1)
        # 3. A repeat only goes to the queue again if the first one never got finished.
        if event.status != WebhookEvent.Status.PROCESSED:
            transaction.on_commit(lambda: process_webhook.delay(event.id), robust=True)
    return Response({"status": "ok"})


@extend_schema(tags=["Payments"], request=SimulatorSerializer, responses=SimulatorResultSerializer)
@api_view(["POST"])
@allow_roles("customer")
def simulator(request):
    """Stands in for the Razorpay window when there are no keys. A 404 everywhere else."""
    if not settings.PAYMENT_SIMULATOR:
        raise ApiError(404, "We could not find what you asked for.")
    form = SimulatorSerializer(data=request.data)
    form.is_valid(raise_exception=True)
    payment = get_object_or_404(
        Payment, razorpay_order_id=form.validated_data["razorpay_order_id"], order__customer=request.user
    )

    gateway = get_gateway()
    outcome = form.validated_data["outcome"]
    if outcome == "success":
        entity = gateway.add_payment(payment, "captured")
    elif outcome == "failed":
        reason = "The payment was declined by the bank."
        entity = gateway.add_payment(
            payment, "failed", error_code="BAD_REQUEST_ERROR", error_description=reason
        )
    else:
        entity = gateway.add_payment(payment, "authorized", settles_in=20, method="upi")
    return Response(
        {
            "outcome": outcome,
            "razorpay_order_id": payment.razorpay_order_id,
            "razorpay_payment_id": entity["id"],
            "razorpay_signature": sign(gateway.secret, f"{payment.razorpay_order_id}|{entity['id']}"),
        }
    )


# --- Admin


@extend_schema(tags=["Admin: payments"], parameters=[PaymentQuery], responses=page_of(PaymentSerializer))
@api_view(["GET"])
@allow_roles("admin")
def payment_list(request):
    query = read_query(request, PaymentQuery)
    payments = filter_dates(Payment.objects.select_related("order__customer").defer("raw"), query)
    if query.get("status"):
        payments = payments.filter(status__in=query["status"])
    if query.get("search"):
        text = query["search"].strip()
        match = (
            Q(razorpay_order_id__icontains=text)
            | Q(razorpay_payment_id__icontains=text)
            | Q(order__customer__email__icontains=text)
        )
        digits = text.upper().removeprefix("CW-")
        if digits.isascii() and digits.isdigit() and len(digits) <= 12:
            match |= Q(order=int(digits))
        payments = payments.filter(match)
    return paginate(payments, query, PaymentSerializer, request)


@extend_schema(tags=["Admin: payments"], parameters=[WebhookQuery], responses=page_of(WebhookEventSerializer))
@api_view(["GET"])
@allow_roles("admin")
def webhook_event_list(request):
    query = read_query(request, WebhookQuery)
    events = filter_dates(WebhookEvent.objects.defer("payload"), query)
    if query.get("status"):
        events = events.filter(status__in=query["status"])
    if query.get("search"):
        text = query["search"]
        events = events.filter(Q(event_id__icontains=text) | Q(event_type__icontains=text))
    return paginate(events, query, WebhookEventSerializer, request)
