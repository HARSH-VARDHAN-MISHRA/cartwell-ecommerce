from rest_framework import serializers

from apps.accounts.serializers import MobileField
from apps.catalog.serializers import ProductSerializer
from apps.core.lists import DatedListQuery
from apps.payments.models import Payment

from .models import CartItem, Order, OrderItem

# --- Cart


class CartItemSerializer(serializers.ModelSerializer):
    product = ProductSerializer()
    line_total = serializers.SerializerMethodField()
    problem = serializers.SerializerMethodField(help_text="Why this item cannot be bought now, or null.")

    class Meta:
        model = CartItem
        fields = ["product", "quantity", "line_total", "problem"]

    def get_line_total(self, item) -> str:
        return str(item.product.price * item.quantity)

    def get_problem(self, item) -> str | None:
        product = item.product
        if not product.is_active or product.deleted_at or not product.category.is_active:
            return "This product is no longer sold."
        if product.stock == 0:
            return "This product is sold out."
        if product.stock < item.quantity:
            return f"Only {product.stock} left."
        return None


class CartSerializer(serializers.Serializer):
    items = CartItemSerializer(many=True)
    total = serializers.DecimalField(max_digits=12, decimal_places=2)
    count = serializers.IntegerField()


class QuantitySerializer(serializers.Serializer):
    quantity = serializers.IntegerField(min_value=1, max_value=1000)


# --- Orders


class CheckoutSerializer(serializers.ModelSerializer):
    expected_total = serializers.DecimalField(
        max_digits=12, decimal_places=2, help_text="The total the customer saw, with delivery and fees"
    )
    shipping_method = serializers.IntegerField(help_text="An id from /api/checkout/options/")
    payment_method = serializers.ChoiceField(Order.PaymentMethod.choices, default=Order.PaymentMethod.ONLINE)
    ship_phone = MobileField()
    ship_address = serializers.CharField(min_length=5, max_length=300)
    ship_pincode = serializers.RegexField(
        r"^[1-9][0-9]{5}$", error_messages={"invalid": "Enter a 6 digit PIN code."}
    )

    class Meta:
        model = Order
        fields = [
            "expected_total",
            "shipping_method",
            "payment_method",
            "ship_name",
            "ship_phone",
            "ship_address",
            "ship_city",
            "ship_state",
            "ship_pincode",
        ]


class ShipSerializer(serializers.ModelSerializer):
    """Both are optional: a small shop may deliver by itself."""

    class Meta:
        model = Order
        fields = ["courier", "tracking_number"]


class CancelSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=200, required=False, allow_blank=True)


class OrderItemSerializer(serializers.ModelSerializer):
    line_total = serializers.DecimalField(max_digits=12, decimal_places=2)
    image = serializers.SerializerMethodField()

    class Meta:
        model = OrderItem
        fields = ["id", "product", "name", "sku", "price", "quantity", "line_total", "image"]

    def get_image(self, item) -> str | None:
        images = item.product.images.all()  # already loaded by the view
        return images[0].image.url if images else None


class OrderPaymentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Payment
        fields = [
            "id",
            "amount",
            "status",
            "method",
            "error_description",
            "razorpay_payment_id",
            "created_at",
        ]


class OrderSerializer(serializers.ModelSerializer):
    number = serializers.CharField()
    items = OrderItemSerializer(many=True)
    payments = OrderPaymentSerializer(many=True)

    class Meta:
        model = Order
        fields = [
            "id",
            "number",
            "status",
            "payment_method",
            "subtotal",
            "shipping_charge",
            "cod_fee",
            "total",
            "expires_at",
            "ship_name",
            "ship_phone",
            "ship_address",
            "ship_city",
            "ship_state",
            "ship_pincode",
            "shipping_name",
            "shipping_estimate",
            "courier",
            "tracking_number",
            "cancel_reason",
            "items",
            "payments",
            "created_at",
            "paid_at",
            "shipped_at",
            "delivered_at",
            "cancelled_at",
        ]


class OrderCustomerSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    full_name = serializers.CharField()
    email = serializers.CharField()


class AdminOrderSerializer(OrderSerializer):
    customer = OrderCustomerSerializer()

    class Meta:
        model = Order
        fields = [*OrderSerializer.Meta.fields, "customer", "stock_held"]


class OrderQuery(DatedListQuery):
    status = serializers.ListField(child=serializers.ChoiceField(Order.Status.choices), required=False)
    payment_method = serializers.ChoiceField(Order.PaymentMethod.choices, required=False)


class AdminOrderQuery(OrderQuery):
    customer = serializers.IntegerField(required=False)
