import re

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from .models import EmailOtp, User


class EmailField(serializers.EmailField):
    def to_internal_value(self, value):
        return super().to_internal_value(value).lower()


class MobileField(serializers.CharField):
    """Accepts +91 98765 43210, 098765-43210 and 9876543210. Saves 9876543210."""

    def to_internal_value(self, value):
        digits = re.sub(r"[\s\-()]", "", super().to_internal_value(value))
        digits = re.sub(r"^(\+?91|0)(?=\d{10}$)", "", digits)
        if not re.fullmatch(r"[6-9][0-9]{9}", digits):
            raise serializers.ValidationError("Enter a 10 digit Indian mobile number.")
        return digits


class NewPasswordField(serializers.CharField):
    def __init__(self, **kwargs):
        super().__init__(write_only=True, trim_whitespace=False, max_length=128, **kwargs)

    def to_internal_value(self, value):
        value = super().to_internal_value(value)
        try:
            validate_password(value)
        except DjangoValidationError as error:
            raise serializers.ValidationError(error.messages) from error
        return value


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "full_name", "email", "mobile", "role"]


class RegisterSerializer(serializers.Serializer):
    full_name = serializers.CharField(min_length=2, max_length=120)
    email = EmailField()
    mobile = MobileField()
    password = NewPasswordField()


class LoginSerializer(serializers.Serializer):
    email = EmailField()
    password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)


class OtpSerializer(serializers.Serializer):
    challenge = serializers.CharField(max_length=64)
    code = serializers.RegexField(r"^[0-9]{6}$", error_messages={"invalid": "Enter the 6 digit code."})


class ResendSerializer(serializers.Serializer):
    challenge = serializers.CharField(max_length=64)


class ForgotSerializer(serializers.Serializer):
    email = EmailField()


class ResetSerializer(OtpSerializer):
    password = NewPasswordField()


class ProfileSerializer(serializers.Serializer):
    """Role and email are left out on purpose: nobody can change them here."""

    full_name = serializers.CharField(min_length=2, max_length=120, required=False)
    mobile = MobileField(required=False)

    def validate_mobile(self, mobile):
        if User.objects.filter(mobile=mobile).exclude(id=self.context["user"].id).exists():
            raise serializers.ValidationError("Another account already uses this number.")
        return mobile


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)
    new_password = NewPasswordField()


class CustomerUpdateSerializer(serializers.Serializer):
    is_active = serializers.BooleanField()


# --- What the API answers


class MessageSerializer(serializers.Serializer):
    message = serializers.CharField()


class ChallengeSerializer(serializers.Serializer):
    challenge = serializers.CharField()
    purpose = serializers.ChoiceField(EmailOtp.Purpose.choices)
    message = serializers.CharField()


class AccessSerializer(serializers.Serializer):
    access = serializers.CharField()
    user = UserSerializer()


class CustomerSerializer(serializers.ModelSerializer):
    order_count = serializers.IntegerField(default=0)
    total_spent = serializers.DecimalField(max_digits=12, decimal_places=2, default=0)

    class Meta:
        model = User
        fields = [
            "id",
            "full_name",
            "email",
            "mobile",
            "is_active",
            "email_verified_at",
            "order_count",
            "total_spent",
            "created_at",
        ]
