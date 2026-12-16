import hashlib
import hmac
import secrets
from datetime import timedelta

from django.conf import settings
from django.core.cache import cache
from django.db import transaction
from django.utils import timezone

from apps.core.errors import ApiError, TooManyRequests
from apps.emails.queue import queue_email

from .models import EmailOtp


def hash_code(challenge, code):
    return hmac.new(settings.SECRET_KEY.encode(), f"{challenge}:{code}".encode(), hashlib.sha256).hexdigest()


def check_otp_limits(email, purpose, ip):
    """One code a minute and five an hour for each email, twenty an hour for each IP address."""
    counters = {
        f"otp:ip:{ip}": settings.OTP_PER_HOUR_IP,
        f"otp:email:{email}": settings.OTP_PER_HOUR_EMAIL,
    }
    for key, limit in counters.items():
        if cache.get(key, 0) >= limit:
            raise TooManyRequests("Too many codes were requested. Please try again in an hour.", 3600)

    # cache.add() is atomic: of two requests at once, only one gets through.
    cooldown_key = f"otp:cooldown:{purpose}:{email}"
    now = int(timezone.now().timestamp())
    if not cache.add(cooldown_key, now, settings.OTP_COOLDOWN_SECONDS):
        started = cache.get(cooldown_key) or now
        wait = max(1, settings.OTP_COOLDOWN_SECONDS - (now - started))
        raise TooManyRequests(f"Please wait {wait} seconds before asking for another code.", wait)

    for key in counters:
        cache.add(key, 0, 3600)
        cache.incr(key)


def send_otp(user, purpose, ip):
    """Make a code, email it, and return the challenge that the browser must send back with it."""
    check_otp_limits(user.email, purpose, ip)

    code = f"{secrets.randbelow(1_000_000):06d}"
    challenge = secrets.token_urlsafe(32)
    expires_at = timezone.now() + timedelta(minutes=settings.OTP_MINUTES)
    with transaction.atomic():
        # A new code ends the previous one for the same purpose.
        EmailOtp.objects.filter(user=user, purpose=purpose, used_at=None).update(used_at=timezone.now())
        EmailOtp.objects.create(
            user=user,
            purpose=purpose,
            challenge=challenge,
            code_hash=hash_code(challenge, code),
            expires_at=expires_at,
        )
        queue_email(
            f"{purpose}_otp",
            {"name": user.full_name, "code": code, "minutes": settings.OTP_MINUTES},
            to=user.email,
            send_before=expires_at,
        )
    return challenge


def check_otp(challenge, purpose, code):
    """Use up a code and return its user. A code works once, even for two requests at once."""
    error = None
    with transaction.atomic():
        otp = (
            EmailOtp.objects.select_for_update(of=("self",))
            .select_related("user")
            .filter(challenge=challenge, purpose=purpose)
            .first()
        )
        if not otp or otp.used_at:
            error = "This code was already used or replaced. Please ask for a new one."
        elif otp.expires_at < timezone.now():
            error = "This code has expired. Please ask for a new one."
        elif otp.attempts >= settings.OTP_MAX_ATTEMPTS:
            error = "Too many wrong tries. Please ask for a new code."
        elif not hmac.compare_digest(otp.code_hash, hash_code(challenge, code)):
            otp.attempts += 1
            otp.save(update_fields=["attempts", "updated_at"])
            left = settings.OTP_MAX_ATTEMPTS - otp.attempts
            error = f"That code is not right. {left} {'try' if left == 1 else 'tries'} left."
        else:
            otp.used_at = timezone.now()
            otp.save(update_fields=["used_at", "updated_at"])

    # Raised after the commit on purpose: inside it, the rollback would forget the wrong try.
    if error:
        # Anyone can start a password reset for any email. Different errors would tell them
        # whether that email has an account, so here every problem gets the same answer.
        if purpose == EmailOtp.Purpose.RESET:
            error = "That code is not right, or it has expired. You can ask for a new one."
        raise ApiError(400, error)
    return otp.user
