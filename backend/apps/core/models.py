from django.conf import settings
from django.db import models


class TimeStamped(models.Model):
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class Alert(TimeStamped):
    """Something an administrator should look at."""

    class Kind(models.TextChoices):
        LOW_STOCK = "low_stock", "Low stock"
        EMAIL_FAILED = "email_failed", "Email failed"
        PAYMENT_MISMATCH = "payment_mismatch", "Payment mismatch"
        LATE_PAYMENT = "late_payment", "Late or double payment"
        REFUND_FAILED = "refund_failed", "Refund failed"
        WEBHOOK_FAILED = "webhook_failed", "Webhook failed"

    kind = models.CharField(max_length=30, choices=Kind.choices)
    message = models.CharField(max_length=500)
    product = models.ForeignKey("catalog.Product", null=True, blank=True, on_delete=models.PROTECT)
    order = models.ForeignKey("orders.Order", null=True, blank=True, on_delete=models.PROTECT)
    resolved_at = models.DateTimeField(null=True, blank=True)
    resolved_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT)

    class Meta:
        ordering = ["-id"]

    @classmethod
    def open_once(cls, kind, message, product=None, order=None):
        """Raise an alert, unless the same one is already waiting for an administrator."""
        cls.objects.get_or_create(
            kind=kind, product=product, order=order, resolved_at=None, defaults={"message": message[:500]}
        )
