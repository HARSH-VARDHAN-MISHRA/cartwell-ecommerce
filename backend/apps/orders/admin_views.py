import re

from django.db.models import Q
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework.decorators import api_view
from rest_framework.generics import get_object_or_404
from rest_framework.response import Response

from apps.core.errors import ApiError
from apps.core.lists import filter_dates, page_of, paginate, read_query
from apps.core.roles import allow_roles

from .actions import cancel_order
from .models import Order
from .serializers import AdminOrderQuery, AdminOrderSerializer, CancelSerializer
from .views import ORDERS

Status = Order.Status
ADMIN_ORDERS = ORDERS.select_related("customer")


@extend_schema(tags=["Admin: orders"], parameters=[AdminOrderQuery], responses=page_of(AdminOrderSerializer))
@api_view(["GET"])
@allow_roles("admin")
def order_list(request):
    query = read_query(request, AdminOrderQuery)
    orders = filter_dates(ADMIN_ORDERS, query)
    if query.get("status"):
        orders = orders.filter(status__in=query["status"])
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


@extend_schema(tags=["Admin: orders"], request=None, responses=AdminOrderSerializer)
@api_view(["POST"])
@allow_roles("admin")
def order_ship(request, order_id):
    # The status is part of the UPDATE, so shipping and cancelling at once cannot both win.
    changed = Order.objects.filter(id=order_id, status=Status.PAID).update(
        status=Status.SHIPPED, shipped_at=timezone.now(), updated_at=timezone.now()
    )
    order = get_object_or_404(ADMIN_ORDERS, id=order_id)
    if not changed:
        raise ApiError(409, "Only a paid order can be shipped.")
    return Response(AdminOrderSerializer(order).data)


@extend_schema(tags=["Admin: orders"], request=None, responses=AdminOrderSerializer)
@api_view(["POST"])
@allow_roles("admin")
def order_deliver(request, order_id):
    changed = Order.objects.filter(id=order_id, status=Status.SHIPPED).update(
        status=Status.DELIVERED, delivered_at=timezone.now(), updated_at=timezone.now()
    )
    order = get_object_or_404(ADMIN_ORDERS, id=order_id)
    if not changed:
        raise ApiError(409, "Only a shipped order can be marked as delivered.")
    return Response(AdminOrderSerializer(order).data)


@extend_schema(tags=["Admin: orders"], request=CancelSerializer, responses=AdminOrderSerializer)
@api_view(["POST"])
@allow_roles("admin")
def order_cancel(request, order_id):
    form = CancelSerializer(data=request.data)
    form.is_valid(raise_exception=True)
    reason = form.validated_data.get("reason") or "Cancelled by the shop"
    cancel_order(Order.objects.all(), order_id, request.user, reason)
    return Response(AdminOrderSerializer(ADMIN_ORDERS.get(id=order_id)).data)
