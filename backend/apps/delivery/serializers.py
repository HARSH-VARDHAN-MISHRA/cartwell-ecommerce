from rest_framework import serializers

from .models import CodSettings, ShippingMethod


class ShippingMethodSerializer(serializers.ModelSerializer):
    class Meta:
        model = ShippingMethod
        fields = ["id", "name", "estimate", "charge", "free_above", "is_active"]
        extra_kwargs = {"charge": {"min_value": 0}, "free_above": {"min_value": 0}}


class CodSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = CodSettings
        fields = ["is_enabled", "min_amount", "max_amount", "fee"]
        extra_kwargs = {name: {"min_value": 0} for name in ("min_amount", "max_amount", "fee")}

    def validate(self, data):
        low = data.get("min_amount", self.instance.min_amount)
        high = data.get("max_amount", self.instance.max_amount)
        if high is not None and high < low:
            raise serializers.ValidationError({"max_amount": ["This must be more than the lowest amount."]})
        return data


# --- What the checkout page shows


class ShippingChoiceSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    name = serializers.CharField()
    estimate = serializers.CharField()
    charge = serializers.DecimalField(max_digits=8, decimal_places=2, help_text="For this cart")
    free_above = serializers.DecimalField(max_digits=10, decimal_places=2, allow_null=True)


class CodChoiceSerializer(serializers.Serializer):
    available = serializers.BooleanField()
    problem = serializers.CharField(allow_null=True, help_text="Why it is not available")
    fee = serializers.DecimalField(max_digits=8, decimal_places=2)


class CheckoutOptionsSerializer(serializers.Serializer):
    subtotal = serializers.DecimalField(max_digits=12, decimal_places=2)
    shipping = ShippingChoiceSerializer(many=True)
    cod = CodChoiceSerializer()


class PlaceSerializer(serializers.Serializer):
    city = serializers.CharField()
    state = serializers.CharField()
