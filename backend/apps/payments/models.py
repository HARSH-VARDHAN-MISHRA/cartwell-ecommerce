from django.db import models
from django.db.models import Q

from apps.core.models import TimeStamped


class Payment(TimeStamped):
    """One attempt to pay for an order, matched to one Razorpay order."""

    class Status(models.TextChoices):
        CREATED = "created"
        PENDING = "pending"  # Razorpay knows about it, but the money is not confirmed
        CAPTURED = "captured"
        FAILED = "failed"
        REFUND_PENDING = "refund_pending"
        REFUNDED = "refunded"

    OPEN = (Status.CREATED, Status.PENDING)

    order = models.ForeignKey("orders.Order", on_delete=models.PROTECT, related_name="payments")
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    currency = models.CharField(max_length=3, default="INR")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.CREATED, db_index=True)
    razorpay_order_id = models.CharField(max_length=40, unique=True, null=True, blank=True)
    razorpay_payment_id = models.CharField(max_length=40, unique=True, null=True, blank=True)
    method = models.CharField(max_length=30, blank=True)
    error_code = models.CharField(max_length=80, blank=True)
    error_description = models.CharField(max_length=300, blank=True)
    verified_at = models.DateTimeField(null=True, blank=True)
    refund_id = models.CharField(max_length=40, blank=True)
    raw = models.JSONField(default=dict, blank=True)  # the last answer from Razorpay, as it came

    class Meta:
        ordering = ["-id"]
        constraints = [
            models.UniqueConstraint(
                fields=["order"],
                condition=Q(status__in=["created", "pending"]),
                name="one_open_payment_per_order",
            ),
        ]

    @property
    def paise(self):
        return int(self.amount * 100)


class WebhookEvent(TimeStamped):
    """The unique event id is what stops a repeated webhook from being processed twice."""

    class Status(models.TextChoices):
        RECEIVED = "received"
        PROCESSED = "processed"
        FAILED = "failed"

    event_id = models.CharField(max_length=100, unique=True)
    event_type = models.CharField(max_length=60)
    payload = models.JSONField()
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.RECEIVED, db_index=True)
    error = models.CharField(max_length=500, blank=True)
    deliveries = models.PositiveIntegerField(default=1)

    class Meta:
        ordering = ["-id"]
