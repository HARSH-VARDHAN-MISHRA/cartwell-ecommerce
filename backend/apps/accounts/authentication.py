from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.authentication import JWTAuthentication

from .models import UserSession


class SessionJWTAuthentication(JWTAuthentication):
    """A valid token is not enough: its session must still be open. One query does both."""

    def get_user(self, validated_token):
        session = (
            UserSession.objects.select_related("user")
            .filter(key=validated_token.get("sid", ""), revoked_at=None, user__is_active=True)
            .first()
        )
        if not session:
            raise AuthenticationFailed()
        return session.user
