import ipaddress
import secrets

from django.conf import settings
from django.core.cache import cache
from rest_framework.response import Response
from rest_framework_simplejwt.tokens import AccessToken, RefreshToken

from apps.core.errors import ApiError, TooManyRequests

from .models import UserSession
from .serializers import UserSerializer

COOKIE_PATH = "/api/auth/"


def client_ip(request):
    ip = request.META.get("REMOTE_ADDR", "")
    if settings.TRUST_PROXY:
        ip = request.headers.get("X-Real-IP", ip)
    try:
        return str(ipaddress.ip_address(ip))
    except ValueError:
        return None


def start_session(request, user):
    """Open a session: the access token goes in the body, the refresh token in an HttpOnly cookie."""
    session = UserSession.objects.create(
        user=user,
        key=secrets.token_urlsafe(32),
        user_agent=request.headers.get("User-Agent", "")[:300],
        ip=client_ip(request),
    )
    access, refresh = AccessToken(), RefreshToken()
    access["sid"] = refresh["sid"] = session.key

    response = Response({"access": str(access), "user": UserSerializer(user).data})
    response.set_cookie(
        settings.REFRESH_COOKIE,
        str(refresh),
        max_age=int(settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"].total_seconds()),
        path=COOKIE_PATH,
        httponly=True,
        secure=settings.REFRESH_COOKIE_SECURE,
        samesite="Strict",
    )
    return response


def check_origin(request):
    """The browser sends the refresh cookie on its own, so check which site is asking."""
    origin = request.headers.get("Origin")
    if origin and origin != settings.SITE_URL:
        raise ApiError(403, "This request came from another site.")


def check_password_with_limit(email, user, password):
    """Check a password. Five wrong ones lock it for fifteen minutes."""
    key = f"login:failures:{email}"
    if cache.get(key, 0) >= settings.LOGIN_MAX_FAILURES:
        minutes = settings.LOGIN_LOCK_MINUTES
        raise TooManyRequests(
            f"Too many wrong passwords. Please try again in {minutes} minutes.", minutes * 60
        )
    if user.check_password(password):
        cache.delete(key)
        return True
    cache.add(key, 0, settings.LOGIN_LOCK_MINUTES * 60)
    cache.incr(key)
    return False
