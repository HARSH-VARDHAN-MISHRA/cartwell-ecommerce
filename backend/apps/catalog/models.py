import uuid
from pathlib import Path

from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Q

from apps.core.models import TimeStamped


class Category(TimeStamped):
    name = models.CharField(max_length=80, unique=True)
    slug = models.SlugField(max_length=90, unique=True)
    is_active = models.BooleanField(default=True)
    cod_allowed = models.BooleanField(default=True)  # may its products be paid in cash?

    class Meta:
        ordering = ["name"]


class Product(TimeStamped):
    """`stock` is only ever changed by change_stock(). Delete is a soft delete."""

    name = models.CharField(max_length=160)
    sku = models.CharField(max_length=40, unique=True)
    description = models.TextField(blank=True)
    category = models.ForeignKey(Category, on_delete=models.PROTECT, related_name="products")
    price = models.DecimalField(max_digits=10, decimal_places=2)
    stock = models.IntegerField(default=0)
    low_stock_at = models.PositiveIntegerField(default=5)
    is_active = models.BooleanField(default=True)
    deleted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            # The last line of defence: even a bug cannot save a negative stock.
            models.CheckConstraint(condition=Q(stock__gte=0), name="product_stock_not_negative"),
            models.CheckConstraint(condition=Q(price__gt=0), name="product_price_positive"),
        ]
        indexes = [models.Index(fields=["is_active", "deleted_at", "category"])]


def image_path(image, filename):
    # A random name: the uploaded one could clash, or be chosen to cause trouble.
    return f"products/{uuid.uuid4().hex}{Path(filename).suffix.lower()}"


class ProductImage(TimeStamped):
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="images")
    image = models.ImageField(upload_to=image_path)
    position = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["position", "id"]


class AuditLog(models.Model):
    """Every product and stock change. A database trigger refuses UPDATE and DELETE here."""

    class Action(models.TextChoices):
        CREATED = "created"
        UPDATED = "updated"
        DELETED = "deleted"
        STOCK = "stock"

    # PROTECT everywhere: SET_NULL would be an UPDATE, and this table refuses those.
    product = models.ForeignKey(Product, on_delete=models.PROTECT, related_name="audit_logs")
    sku = models.CharField(max_length=40)
    product_name = models.CharField(max_length=160)
    action = models.CharField(max_length=10, choices=Action.choices)
    changes = models.JSONField(default=dict)
    stock_before = models.IntegerField(validators=[MinValueValidator(0)])
    stock_after = models.IntegerField(validators=[MinValueValidator(0)])
    reason = models.CharField(max_length=200, blank=True)
    order = models.ForeignKey("orders.Order", null=True, blank=True, on_delete=models.PROTECT)
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT)
    actor_email = models.CharField(max_length=254)  # "system" when no person did it
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-id"]
