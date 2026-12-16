from datetime import timedelta
from decimal import Decimal

from django.db.models import Count, F, Q, Sum
from django.db.models.functions import TruncDate
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.decorators import api_view
from rest_framework.response import Response

from apps.accounts.models import User
from apps.accounts.serializers import CustomerSerializer
from apps.catalog.models import AuditLog, Product
from apps.catalog.serializers import AuditLogSerializer
from apps.core.models import Alert
from apps.core.roles import allow_roles
from apps.emails.models import EmailLog
from apps.emails.views import EmailLogSerializer
from apps.orders.models import Order
from apps.orders.serializers import OrderCustomerSerializer
from apps.payments.models import Payment

DAYS = 14


class RecentOrderSerializer(serializers.ModelSerializer):
    number = serializers.CharField()
    customer = OrderCustomerSerializer()

    class Meta:
        model = Order
        fields = ["id", "number", "status", "total", "customer", "created_at"]


class LowStockSerializer(serializers.ModelSerializer):
    class Meta:
        model = Product
        fields = ["id", "name", "sku", "stock", "low_stock_at"]


class RevenueDaySerializer(serializers.Serializer):
    date = serializers.DateField()
    total = serializers.DecimalField(max_digits=12, decimal_places=2)


class DashboardSerializer(serializers.Serializer):
    total_customers = serializers.IntegerField()
    total_products = serializers.IntegerField()
    available_stock = serializers.IntegerField(help_text="Units of products that are not deleted")
    open_alerts = serializers.IntegerField()
    revenue = serializers.DecimalField(
        max_digits=14, decimal_places=2, help_text="Verified payments only. Refunds are not counted."
    )
    revenue_by_day = RevenueDaySerializer(many=True)
    orders_by_status = serializers.DictField(child=serializers.IntegerField())
    payments_by_status = serializers.DictField(child=serializers.IntegerField())
    recent_customers = CustomerSerializer(many=True)
    recent_orders = RecentOrderSerializer(many=True)
    low_stock = LowStockSerializer(many=True)
    recent_stock_logs = AuditLogSerializer(many=True)
    recent_emails = EmailLogSerializer(many=True)


@extend_schema(tags=["Admin: dashboard"], responses=DashboardSerializer)
@api_view(["GET"])
@allow_roles("admin")
def dashboard(request):
    customers = User.objects.filter(role=User.Role.CUSTOMER)
    products = Product.objects.filter(deleted_at=None)
    verified = Payment.objects.filter(status=Payment.Status.CAPTURED)

    # Every status is listed, also the ones with nothing in them.
    orders = dict(Order.objects.order_by().values_list("status").annotate(Count("id")))
    payments = dict(Payment.objects.order_by().values_list("status").annotate(Count("id")))

    # Every day is listed, also the ones with no sales, so the chart has no holes.
    first_day = timezone.localdate() - timedelta(days=DAYS - 1)
    by_day = dict(
        verified.order_by()
        .filter(verified_at__date__gte=first_day)
        .annotate(day=TruncDate("verified_at"))
        .values_list("day")
        .annotate(Sum("amount"))
    )
    days = [first_day + timedelta(days=number) for number in range(DAYS)]

    data = {
        "total_customers": customers.count(),
        "total_products": products.count(),
        "available_stock": products.aggregate(total=Sum("stock"))["total"] or 0,
        "open_alerts": Alert.objects.filter(resolved_at=None).count(),
        "revenue": verified.aggregate(total=Sum("amount"))["total"] or Decimal(0),
        "revenue_by_day": [{"date": day, "total": by_day.get(day, Decimal(0))} for day in days],
        "orders_by_status": {status: orders.get(status, 0) for status in Order.Status.values},
        "payments_by_status": {status: payments.get(status, 0) for status in Payment.Status.values},
        "recent_customers": customers.annotate(order_count=Count("orders")).order_by("-id")[:5],
        "recent_orders": Order.objects.select_related("customer")[:5],
        "low_stock": products.filter(is_active=True, stock__lte=F("low_stock_at")).order_by("stock", "id")[
            :8
        ],
        "recent_stock_logs": AuditLog.objects.filter(
            Q(action=AuditLog.Action.STOCK) | ~Q(stock_before=F("stock_after"))
        )[:10],
        "recent_emails": EmailLog.objects.defer("html")[:10],
    }
    return Response(DashboardSerializer(data).data)
