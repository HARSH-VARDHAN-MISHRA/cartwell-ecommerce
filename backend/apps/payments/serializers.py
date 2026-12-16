from rest_framework import serializers

from apps.core.lists import DatedListQuery

from .models import Payment, WebhookEvent


class CheckoutDataSerializer(serializers.Serializer):
    """Everything the browser needs to open Razorpay Checkout."""

    key_id = serializers.CharField()
    razorpay_order_id = serializers.CharField()
    amount = serializers.IntegerField(help_text="In paise")
    currency = serializers.CharField()
    seconds_left = serializers.IntegerField()
    simulator = serializers.BooleanField(help_text="True when there are no Razorpay keys")


class VerifySerializer(serializers.Serializer):
    razorpay_order_id = serializers.CharField(max_length=40)
    razorpay_payment_id = serializers.CharField(max_length=40)
    razorpay_signature = serializers.RegexField(r"^[0-9a-f]{64}$")


class SimulatorSerializer(serializers.Serializer):
    razorpay_order_id = serializers.CharField(max_length=40)
    outcome = serializers.ChoiceField(["success", "failed", "delayed"])


class SimulatorResultSerializer(serializers.Serializer):
    outcome = serializers.CharField()
    razorpay_order_id = serializers.CharField()
    razorpay_payment_id = serializers.CharField()
    razorpay_signature = serializers.CharField()


class PaymentSerializer(serializers.ModelSerializer):
    order_number = serializers.CharField(source="order.number")
    customer_email = serializers.CharField(source="order.customer.email")

    class Meta:
        model = Payment
        fields = [
            "id",
            "order",
            "order_number",
            "customer_email",
            "amount",
            "currency",
            "status",
            "method",
            "razorpay_order_id",
            "razorpay_payment_id",
            "error_code",
            "error_description",
            "refund_id",
            "verified_at",
            "created_at",
        ]


class WebhookEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = WebhookEvent
        fields = ["id", "event_id", "event_type", "status", "error", "deliveries", "created_at", "updated_at"]


class PaymentQuery(DatedListQuery):
    status = serializers.ListField(child=serializers.ChoiceField(Payment.Status.choices), required=False)


class WebhookQuery(DatedListQuery):
    status = serializers.ListField(child=serializers.ChoiceField(WebhookEvent.Status.choices), required=False)
