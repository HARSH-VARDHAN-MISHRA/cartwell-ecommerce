from django.db import models
from django.db.models import Q

from apps.core.models import TimeStamped


class ShippingMethod(TimeStamped):
    """One way to send a parcel, such as "Standard" or "Express"."""

    name = models.CharField(max_length=60, unique=True)
    estimate = models.CharField(max_length=60, help_text='Shown to the customer, such as "3 to 6 days"')
    charge = models.DecimalField(max_digits=8, decimal_places=2, default=0)
    # Empty: the charge always applies.
    free_above = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["charge", "id"]
        constraints = [
            models.CheckConstraint(condition=Q(charge__gte=0), name="shipping_charge_not_negative"),
        ]


class CodSettings(TimeStamped):
    """The rules for cash on delivery. There is one row. Categories have their own `cod_allowed`."""

    is_enabled = models.BooleanField(default=True)
    min_amount = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    # Empty: no upper limit.
    max_amount = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True, default=5000)
    fee = models.DecimalField(max_digits=8, decimal_places=2, default=40)

    @classmethod
    def load(cls):
        return cls.objects.get_or_create(pk=1)[0]
