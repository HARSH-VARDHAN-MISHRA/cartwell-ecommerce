from django.contrib.auth.models import AbstractBaseUser, BaseUserManager
from django.db import models

from apps.core.models import TimeStamped


class User(AbstractBaseUser, TimeStamped):
    """Email is the login. A verified user is switched off, never deleted."""

    class Role(models.TextChoices):
        ADMIN = "admin"
        CUSTOMER = "customer"

    full_name = models.CharField(max_length=120)
    email = models.EmailField(unique=True)  # always saved in lower case
    mobile = models.CharField(max_length=10, unique=True)
    role = models.CharField(max_length=10, choices=Role.choices, default=Role.CUSTOMER)
    is_active = models.BooleanField(default=False)
    email_verified_at = models.DateTimeField(null=True, blank=True)

    last_login = None
    objects = BaseUserManager()
    USERNAME_FIELD = "email"


class UserSession(TimeStamped):
    """One signed-in browser. Both tokens carry its key, so revoking it works at once."""

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="sessions")
    key = models.CharField(max_length=64, unique=True)
    user_agent = models.CharField(max_length=300, blank=True)
    ip = models.GenericIPAddressField(null=True, blank=True)
    last_used_at = models.DateTimeField(auto_now_add=True)
    revoked_at = models.DateTimeField(null=True, blank=True)


class EmailOtp(TimeStamped):
    """A one-time code. Only its HMAC is stored, so a leaked table reveals no codes."""

    class Purpose(models.TextChoices):
        REGISTER = "register"
        LOGIN = "login"
        RESET = "reset"

    user = models.ForeignKey(User, on_delete=models.CASCADE)
    purpose = models.CharField(max_length=10, choices=Purpose.choices)
    challenge = models.CharField(max_length=64, unique=True)
    code_hash = models.CharField(max_length=64)
    expires_at = models.DateTimeField()
    attempts = models.PositiveIntegerField(default=0)
    used_at = models.DateTimeField(null=True, blank=True)
