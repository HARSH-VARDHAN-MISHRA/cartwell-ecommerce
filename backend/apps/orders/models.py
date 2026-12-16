from django.conf import settings
from django.db import models
from django.db.models import F, Q

from apps.catalog.models import Product
from apps.core.models import TimeStamped


class Cart(TimeStamped):
    """One for each customer. Checkout locks this row, so a double click waits here."""

    customer = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)


class CartItem(TimeStamped):
    cart = models.ForeignKey(Cart, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(Product, on_delete=models.CASCADE)
    quantity = models.PositiveIntegerField()

    class Meta:
        ordering = ["id"]
        constraints = [
            models.UniqueConstraint(fields=["cart", "product"], name="cart_item_once_per_product"),
            models.CheckConstraint(condition=Q(quantity__gte=1), name="cart_item_quantity_positive"),
        ]


class Order(TimeStamped):
    class Status(models.TextChoices):
        PENDING_PAYMENT = "pending_payment", "Waiting for payment"
        CONFIRMED = "confirmed", "Confirmed"  # cash on delivery: accepted, and paid at the door
        PAID = "paid", "Paid"
        SHIPPED = "shipped", "Shipped"
        DELIVERED = "delivered", "Delivered"
        PAYMENT_FAILED = "payment_failed", "Payment failed"
        EXPIRED = "expired", "Expired"
        CANCELLED = "cancelled", "Cancelled"

    class PaymentMethod(models.TextChoices):
        ONLINE = "online", "Online"
        COD = "cod", "Cash on delivery"

    customer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="orders")
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.PENDING_PAYMENT, db_index=True
    )
    payment_method = models.CharField(
        max_length=10, choices=PaymentMethod.choices, default=PaymentMethod.ONLINE
    )
    # total = subtotal + shipping_charge + cod_fee. The database checks it.
    subtotal = models.DecimalField(max_digits=12, decimal_places=2)
    shipping_charge = models.DecimalField(max_digits=8, decimal_places=2, default=0)
    cod_fee = models.DecimalField(max_digits=8, decimal_places=2, default=0)
    total = models.DecimalField(max_digits=12, decimal_places=2)
    idempotency_key = models.UUIDField()
    # "Is this order holding stock right now?" It makes "give the stock back once" simple.
    stock_held = models.BooleanField(default=False)
    # When an unpaid online order gives its stock back. Empty for cash on delivery.
    expires_at = models.DateTimeField(db_index=True, null=True, blank=True)

    ship_name = models.CharField(max_length=120)
    ship_phone = models.CharField(max_length=10)
    ship_address = models.CharField(max_length=300)
    ship_city = models.CharField(max_length=80)
    ship_state = models.CharField(max_length=80)
    ship_pincode = models.CharField(max_length=6)
    # Copied from the shipping method, so later changes to it do not change old orders.
    shipping_name = models.CharField(max_length=60, blank=True)
    shipping_estimate = models.CharField(max_length=60, blank=True)
    courier = models.CharField(max_length=60, blank=True)
    tracking_number = models.CharField(max_length=60, blank=True)

    paid_at = models.DateTimeField(null=True, blank=True)
    shipped_at = models.DateTimeField(null=True, blank=True)
    delivered_at = models.DateTimeField(null=True, blank=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    cancelled_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    cancel_reason = models.CharField(max_length=200, blank=True)

    class Meta:
        ordering = ["-id"]
        constraints = [
            models.UniqueConstraint(fields=["customer", "idempotency_key"], name="order_once_per_key"),
            models.CheckConstraint(
                condition=Q(total=F("subtotal") + F("shipping_charge") + F("cod_fee")),
                name="order_total_adds_up",
            ),
        ]

    @property
    def number(self):
        return f"CW-{self.id:05d}"

    @property
    def is_cod(self):
        return self.payment_method == self.PaymentMethod.COD


class OrderItem(models.Model):
    """Name, SKU and price are copied, so later edits to the product do not change old orders."""

    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(Product, on_delete=models.PROTECT)
    name = models.CharField(max_length=160)
    sku = models.CharField(max_length=40)
    price = models.DecimalField(max_digits=10, decimal_places=2)
    quantity = models.PositiveIntegerField()

    class Meta:
        ordering = ["id"]

    @property
    def line_total(self):
        return self.price * self.quantity
