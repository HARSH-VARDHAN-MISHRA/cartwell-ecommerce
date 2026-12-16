import re

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework.decorators import api_view
from rest_framework.generics import get_object_or_404
from rest_framework.response import Response

from apps.core.errors import ApiError
from apps.core.lists import filter_dates, page_of, paginate, read_query
from apps.core.roles import allow_roles
from apps.emails.queue import queue_email
from apps.payments.models import Payment

from .actions import cancel_order
from .models import Order
from .serializers import AdminOrderQuery, AdminOrderSerializer, CancelSerializer, ShipSerializer
from .views import ORDERS

Status = Order.Status
ADMIN_ORDERS = ORDERS.select_related("customer")
LOCKED = Order.objects.select_related("customer").select_for_update(of=("self",))


@extend_schema(tags=["Admin: orders"], parameters=[AdminOrderQuery], responses=page_of(AdminOrderSerializer))
@api_view(["GET"])
@allow_roles("admin")
def order_list(request):
    query = read_query(request, AdminOrderQuery)
    orders = filter_dates(ADMIN_ORDERS, query)
    if query.get("status"):
        orders = orders.filter(status__in=query["status"])
    if query.get("payment_method"):
        orders = orders.filter(payment_method=query["payment_method"])
    if "customer" in query:
        orders = orders.filter(customer=query["customer"])
    if query.get("search"):
        text = query["search"].strip()
        match = (
            Q(customer__email__icontains=text)
            | Q(customer__full_name__icontains=text)
            | Q(ship_phone__contains=text)
        )
        number = re.fullmatch(r"(?:CW-?)?([0-9]{1,12})", text, re.IGNORECASE)
        if number:
            match |= Q(id=int(number[1]))
        orders = orders.filter(match)
    return paginate(orders, query, AdminOrderSerializer, request)


@extend_schema(tags=["Admin: orders"], responses=AdminOrderSerializer)
@api_view(["GET"])
@allow_roles("admin")
def order_detail(request, order_id):
    return Response(AdminOrderSerializer(get_object_or_404(ADMIN_ORDERS, id=order_id)).data)


@extend_schema(tags=["Admin: orders"], request=ShipSerializer, responses=AdminOrderSerializer)
@api_view(["POST"])
@allow_roles("admin")
def order_ship(request, order_id):
    form = ShipSerializer(data=request.data)
    form.is_valid(raise_exception=True)
    with transaction.atomic():
        # Locked, so shipping and cancelling at once cannot both win.
        order = get_object_or_404(LOCKED, id=order_id)
        if order.status not in (Status.PAID, Status.CONFIRMED):
            raise ApiError(409, "Only a paid or a confirmed cash order can be shipped.")
        order.status = Status.SHIPPED
        order.shipped_at = timezone.now()
        order.courier = form.validated_data.get("courier", "")
        order.tracking_number = form.validated_data.get("tracking_number", "")
        order.save()
        queue_email("order_shipped", {"order": order}, to=order.customer.email, order=order)
    return Response(AdminOrderSerializer(ADMIN_ORDERS.get(id=order_id)).data)


@extend_schema(tags=["Admin: orders"], request=None, responses=AdminOrderSerializer)
@api_view(["POST"])
@allow_roles("admin")
def order_deliver(request, order_id):
    """Delivered. For a cash order this also records the money, so it counts as revenue from now on."""
    with transaction.atomic():
        order = get_object_or_404(LOCKED, id=order_id)
        if order.status != Status.SHIPPED:
            raise ApiError(409, "Only a shipped order can be marked as delivered.")
        now = timezone.now()
        order.status = Status.DELIVERED
        order.delivered_at = now
        if order.is_cod:
            order.paid_at = now
            Payment.objects.create(
                order=order,
                amount=order.total,
                method="cod",
                status=Payment.Status.CAPTURED,
                verified_at=now,
                raw={"note": f"Cash, confirmed by {request.user.email}"},
            )
        order.save()
    return Response(AdminOrderSerializer(ADMIN_ORDERS.get(id=order_id)).data)


@extend_schema(tags=["Admin: orders"], request=CancelSerializer, responses=AdminOrderSerializer)
@api_view(["POST"])
@allow_roles("admin")
def order_cancel(request, order_id):
    form = CancelSerializer(data=request.data)
    form.is_valid(raise_exception=True)
    reason = form.validated_data.get("reason") or "Cancelled by the shop"
    cancel_order(Order.objects.all(), order_id, request.user, reason)
    return Response(AdminOrderSerializer(ADMIN_ORDERS.get(id=order_id)).data)
