from django.db import transaction
from django.db.models import Count, DecimalField, OuterRef, Q, Subquery, Sum, Value
from django.db.models.functions import Coalesce
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.decorators import api_view
from rest_framework.generics import get_object_or_404
from rest_framework.response import Response

from apps.core.errors import ApiError
from apps.core.lists import DatedListQuery, filter_dates, page_of, paginate, read_query
from apps.core.roles import allow_roles
from apps.payments.models import Payment

from .models import User, UserSession
from .serializers import CustomerSerializer, CustomerUpdateSerializer

MONEY = DecimalField(max_digits=12, decimal_places=2)
# Money is added up in its own query: joining orders and payments together would count rows twice.
SPENT = (
    Payment.objects.filter(order__customer=OuterRef("pk"), status=Payment.Status.CAPTURED)
    .order_by()
    .values("order__customer")
    .annotate(total=Sum("amount"))
    .values("total")
)
CUSTOMERS = User.objects.filter(role=User.Role.CUSTOMER).annotate(
    order_count=Count("orders"),
    total_spent=Coalesce(Subquery(SPENT, output_field=MONEY), Value(0, output_field=MONEY)),
)


class CustomerQuery(DatedListQuery):
    is_active = serializers.BooleanField(required=False)
    verified = serializers.BooleanField(required=False)


@extend_schema(tags=["Admin: customers"], parameters=[CustomerQuery], responses=page_of(CustomerSerializer))
@api_view(["GET"])
@allow_roles("admin")
def customer_list(request):
    query = read_query(request, CustomerQuery)
    customers = filter_dates(CUSTOMERS.order_by("-id"), query)
    if "is_active" in query:
        customers = customers.filter(is_active=query["is_active"])
    if "verified" in query:
        customers = customers.filter(email_verified_at__isnull=not query["verified"])
    if query.get("search"):
        text = query["search"]
        customers = customers.filter(
            Q(full_name__icontains=text) | Q(email__icontains=text) | Q(mobile__icontains=text)
        )
    return paginate(customers, query, CustomerSerializer, request)


@extend_schema(tags=["Admin: customers"], request=CustomerUpdateSerializer, responses=CustomerSerializer)
@api_view(["GET", "PATCH"])
@allow_roles("admin")
def customer_detail(request, customer_id):
    """PATCH switches a customer on or off. Switching off signs them out everywhere."""
    customer = get_object_or_404(CUSTOMERS, id=customer_id)
    if request.method == "PATCH":
        form = CustomerUpdateSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        if not customer.email_verified_at:
            raise ApiError(409, "This customer has not confirmed their email yet.")
        customer.is_active = form.validated_data["is_active"]
        with transaction.atomic():
            customer.save(update_fields=["is_active", "updated_at"])
            if not customer.is_active:
                UserSession.objects.filter(user=customer, revoked_at=None).update(revoked_at=timezone.now())
    return Response(CustomerSerializer(customer).data)
