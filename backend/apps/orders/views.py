import uuid
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework.decorators import api_view
from rest_framework.generics import get_object_or_404
from rest_framework.response import Response

from apps.catalog.stock import OutOfStock, change_stock
from apps.catalog.views import ON_SALE
from apps.core.errors import ApiError
from apps.core.lists import filter_dates, page_of, paginate, read_query
from apps.core.roles import allow_roles
from apps.delivery.models import CodSettings, ShippingMethod
from apps.delivery.rules import cod_problem, shipping_charge
from apps.emails.queue import queue_email

from .actions import cancel_order
from .models import Cart, CartItem, Order, OrderItem
from .serializers import (
    CancelSerializer,
    CartSerializer,
    CheckoutSerializer,
    OrderQuery,
    OrderSerializer,
    QuantitySerializer,
)

ORDERS = Order.objects.prefetch_related("items__product__images", "payments")


def cart_response(customer):
    """Every cart endpoint answers with the whole cart."""
    items = list(
        CartItem.objects.filter(cart__customer=customer)
        .select_related("product__category")
        .prefetch_related("product__images")
    )
    total = sum(item.product.price * item.quantity for item in items)
    count = sum(item.quantity for item in items)
    return Response(CartSerializer({"items": items, "total": total, "count": count}).data)


@extend_schema(tags=["Cart"], responses=CartSerializer)
@api_view(["GET"])
@allow_roles("customer")
def cart_detail(request):
    return cart_response(request.user)


@extend_schema(tags=["Cart"], request=QuantitySerializer, responses=CartSerializer)
@api_view(["PUT", "DELETE"])
@allow_roles("customer")
def cart_item(request, product_id):
    """PUT sets the quantity (it does not add to it), so sending it twice is safe."""
    if request.method == "DELETE":
        CartItem.objects.filter(cart__customer=request.user, product=product_id).delete()
        return cart_response(request.user)

    form = QuantitySerializer(data=request.data)
    form.is_valid(raise_exception=True)
    quantity = form.validated_data["quantity"]

    # Only a friendly early check. Checkout checks again, with the product locked.
    product = get_object_or_404(ON_SALE, id=product_id)
    if product.stock < quantity:
        raise OutOfStock(product)

    cart, _ = Cart.objects.get_or_create(customer=request.user)
    CartItem.objects.update_or_create(cart=cart, product=product, defaults={"quantity": quantity})
    return cart_response(request.user)


@extend_schema(methods=["GET"], tags=["Orders"], parameters=[OrderQuery], responses=page_of(OrderSerializer))
@extend_schema(
    methods=["POST"],
    tags=["Orders"],
    request=CheckoutSerializer,
    responses={201: OrderSerializer, 200: OrderSerializer},
    parameters=[
        OpenApiParameter(
            "Idempotency-Key",
            OpenApiTypes.UUID,
            OpenApiParameter.HEADER,
            required=True,
            description="Make one when the checkout page opens. Repeating a request with the same "
            "key returns the same order (200) instead of creating a second one.",
        )
    ],
)
@api_view(["GET", "POST"])
@allow_roles("customer")
def order_list(request):
    if request.method == "GET":
        query = read_query(request, OrderQuery)
        orders = filter_dates(ORDERS.filter(customer=request.user), query)
        if query.get("status"):
            orders = orders.filter(status__in=query["status"])
        if query.get("payment_method"):
            orders = orders.filter(payment_method=query["payment_method"])
        return paginate(orders, query, OrderSerializer, request)

    # --- Checkout
    try:
        key = uuid.UUID(request.headers.get("Idempotency-Key", ""))
    except ValueError as error:
        raise ApiError(400, "The Idempotency-Key header must be a UUID.") from error
    form = CheckoutSerializer(data=request.data)
    form.is_valid(raise_exception=True)
    address = dict(form.validated_data)
    expected_total = address.pop("expected_total")
    shipping_id = address.pop("shipping_method")
    is_cod = address["payment_method"] == Order.PaymentMethod.COD

    Cart.objects.get_or_create(customer=request.user)
    with transaction.atomic():
        # 1. Lock the cart. The second request of a double click waits here.
        cart = Cart.objects.select_for_update().get(customer=request.user)

        # 2. This key already made an order: return it. Nothing else happens.
        existing = ORDERS.filter(customer=request.user, idempotency_key=key).first()
        if existing:
            return Response(OrderSerializer(existing).data, status=200)

        # 3. Read the cart.
        items = list(cart.items.select_related("product__category"))
        if not items:
            raise ApiError(400, "Your cart is empty.")

        # 4. Every product must still be on sale.
        for item in items:
            product = item.product
            if not product.is_active or product.deleted_at or not product.category.is_active:
                raise ApiError(409, f"{product.name} is no longer sold. Please remove it from your cart.")

        # 5. Work out the delivery. The page hid what is not allowed, but a request can say anything.
        subtotal = sum(item.product.price * item.quantity for item in items)
        shipping = ShippingMethod.objects.filter(id=shipping_id, is_active=True).first()
        if not shipping:
            raise ApiError(409, "This delivery option is no longer offered. Please choose another one.")
        delivery_charge = shipping_charge(shipping, subtotal)
        cod_fee = 0
        if is_cod:
            rules = CodSettings.load()
            problem = cod_problem(rules, items, subtotal)
            if problem:
                raise ApiError(409, problem)
            cod_fee = rules.fee

        # 6. Use our prices. If one changed, say so: nobody pays a price they did not see.
        total = subtotal + delivery_charge + cod_fee
        if total != expected_total:
            raise ApiError(
                409, "A price changed while you were shopping. Please check the new total.", total=str(total)
            )

        # 7. Create the order and take the stock. Not enough stock raises an error, and
        #    the transaction removes the order again. Only an online order has a time limit:
        #    a cash order is complete now, and its money is collected at the door.
        order = Order.objects.create(
            customer=request.user,
            status=Order.Status.CONFIRMED if is_cod else Order.Status.PENDING_PAYMENT,
            subtotal=subtotal,
            shipping_charge=delivery_charge,
            cod_fee=cod_fee,
            total=total,
            shipping_name=shipping.name,
            shipping_estimate=shipping.estimate,
            idempotency_key=key,
            stock_held=True,
            expires_at=None if is_cod else timezone.now() + timedelta(minutes=settings.ORDER_HOLD_MINUTES),
            **address,
        )
        change_stock(
            {item.product_id: -item.quantity for item in items},
            f"Sold in {order.number}",
            actor=request.user,
            order=order,
        )
        OrderItem.objects.bulk_create(
            OrderItem(
                order=order,
                product=item.product,
                name=item.product.name,
                sku=item.product.sku,
                price=item.product.price,
                quantity=item.quantity,
            )
            for item in items
        )

        # 8. Empty the cart. Only what was bought: another tab may have added something.
        cart.items.filter(id__in=[item.id for item in items]).delete()
        queue_email("order_confirmation", {"order": order}, to=request.user.email, order=order)
        queue_email("admin_new_order", {"order": order}, order=order)

    # Razorpay is not called here, so a slow Razorpay never holds a lock.
    return Response(OrderSerializer(ORDERS.get(id=order.id)).data, status=201)


@extend_schema(tags=["Orders"], responses=OrderSerializer)
@api_view(["GET"])
@allow_roles("customer")
def order_detail(request, order_id):
    order = get_object_or_404(ORDERS.filter(customer=request.user), id=order_id)
    return Response(OrderSerializer(order).data)


@extend_schema(tags=["Orders"], request=CancelSerializer, responses=OrderSerializer)
@api_view(["POST"])
@allow_roles("customer")
def order_cancel(request, order_id):
    form = CancelSerializer(data=request.data)
    form.is_valid(raise_exception=True)
    reason = form.validated_data.get("reason") or "Cancelled by the customer"
    cancel_order(Order.objects.filter(customer=request.user), order_id, request.user, reason)
    return Response(OrderSerializer(ORDERS.get(id=order_id)).data)
