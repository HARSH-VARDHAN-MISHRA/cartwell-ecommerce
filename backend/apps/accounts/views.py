import secrets

from django.conf import settings
from django.contrib.auth.hashers import make_password
from django.db import IntegrityError, transaction
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import AccessToken, RefreshToken

from apps.core.errors import ApiError
from apps.core.roles import allow_roles
from apps.emails.queue import queue_email

from .models import EmailOtp, User, UserSession
from .otp import check_otp, check_otp_limits, send_otp
from .serializers import (
    AccessSerializer,
    ChallengeSerializer,
    ChangePasswordSerializer,
    ForgotSerializer,
    LoginSerializer,
    MessageSerializer,
    OtpSerializer,
    ProfileSerializer,
    RegisterSerializer,
    ResendSerializer,
    ResetSerializer,
    UserSerializer,
)
from .sessions import COOKIE_PATH, check_origin, check_password_with_limit, client_ip, start_session

Purpose = EmailOtp.Purpose
CODE_SENT = "We sent a 6 digit code to your email."


@extend_schema(tags=["Account"], request=RegisterSerializer, responses={201: ChallengeSerializer})
@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def register(request):
    form = RegisterSerializer(data=request.data)
    form.is_valid(raise_exception=True)
    data = form.validated_data

    # 1. A verified account keeps its email and mobile number.
    verified = User.objects.exclude(email_verified_at=None)
    errors = {}
    if verified.filter(email=data["email"]).exists():
        errors["email"] = ["An account with this email already exists. Try signing in."]
    if verified.filter(mobile=data["mobile"]).exists():
        errors["mobile"] = ["An account with this number already exists."]
    if errors:
        raise ApiError(400, "Please check the highlighted fields.", errors=errors)

    # 2. Save the account switched off. If this person started before but never
    #    verified, the old details are replaced.
    try:
        with transaction.atomic():
            unverified = User.objects.filter(email_verified_at=None)
            unverified.filter(mobile=data["mobile"]).exclude(email=data["email"]).delete()
            user, _ = User.objects.update_or_create(
                email=data["email"],
                defaults={
                    "full_name": data["full_name"],
                    "mobile": data["mobile"],
                    "password": make_password(data["password"]),
                    "role": User.Role.CUSTOMER,
                    "is_active": False,
                },
            )
            # 3. Send the code. Over the limit this raises, and nothing above is saved.
            challenge = send_otp(user, Purpose.REGISTER, client_ip(request))
    except IntegrityError as error:
        raise ApiError(409, "This account is being created right now. Please try again.") from error
    return Response({"challenge": challenge, "purpose": Purpose.REGISTER, "message": CODE_SENT}, status=201)


@extend_schema(tags=["Account"], request=OtpSerializer, responses=AccessSerializer)
@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def register_verify(request):
    form = OtpSerializer(data=request.data)
    form.is_valid(raise_exception=True)
    user = check_otp(form.validated_data["challenge"], Purpose.REGISTER, form.validated_data["code"])

    with transaction.atomic():
        user.is_active = True
        user.email_verified_at = timezone.now()
        user.save(update_fields=["is_active", "email_verified_at", "updated_at"])
        queue_email("welcome", {"name": user.full_name}, to=user.email)
        queue_email(
            "admin_new_customer", {"name": user.full_name, "email": user.email, "mobile": user.mobile}
        )
    # They just proved the email with a code, so a second code right now would add nothing.
    return start_session(request, user)


@extend_schema(tags=["Account"], request=LoginSerializer, responses=ChallengeSerializer)
@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def login(request):
    form = LoginSerializer(data=request.data)
    form.is_valid(raise_exception=True)
    email, password = form.validated_data["email"], form.validated_data["password"]

    # 1. Check the password. For an unknown email we hash it anyway, so that both cases
    #    take the same time and give the same answer.
    user = User.objects.filter(email=email).first()
    if not user:
        make_password(password)
        user = User(password=make_password(None))
    if not check_password_with_limit(email, user, password):
        raise ApiError(400, "The email or password is not right.")

    # 2. The password is right, but the account may not be ready.
    if not user.email_verified_at:
        challenge = send_otp(user, Purpose.REGISTER, client_ip(request))
        message = "Your email is not confirmed yet. " + CODE_SENT
        return Response({"challenge": challenge, "purpose": Purpose.REGISTER, "message": message})
    if not user.is_active:
        raise ApiError(403, "This account is switched off. Please contact us.")

    # 3. No tokens yet: the second step is the emailed code.
    challenge = send_otp(user, Purpose.LOGIN, client_ip(request))
    return Response({"challenge": challenge, "purpose": Purpose.LOGIN, "message": CODE_SENT})


@extend_schema(tags=["Account"], request=OtpSerializer, responses=AccessSerializer)
@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def login_verify(request):
    form = OtpSerializer(data=request.data)
    form.is_valid(raise_exception=True)
    user = check_otp(form.validated_data["challenge"], Purpose.LOGIN, form.validated_data["code"])
    if not user.is_active:
        raise ApiError(403, "This account is switched off. Please contact us.")
    return start_session(request, user)


@extend_schema(tags=["Account"], request=ResendSerializer, responses=ChallengeSerializer)
@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def otp_resend(request):
    """For registration and login. To resend a reset code, call `password/forgot/` again."""
    form = ResendSerializer(data=request.data)
    form.is_valid(raise_exception=True)
    otp = (
        EmailOtp.objects.select_related("user")
        .filter(challenge=form.validated_data["challenge"], used_at=None)
        .exclude(purpose=Purpose.RESET)
        .first()
    )
    # A challenge stops being useful after an hour, so an old one cannot send emails forever.
    if not otp or (timezone.now() - otp.created_at).total_seconds() > 3600:
        raise ApiError(400, "Please start again.")
    challenge = send_otp(otp.user, otp.purpose, client_ip(request))
    return Response({"challenge": challenge, "purpose": otp.purpose, "message": CODE_SENT})


@extend_schema(tags=["Account"], request=ForgotSerializer, responses=ChallengeSerializer)
@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def password_forgot(request):
    form = ForgotSerializer(data=request.data)
    form.is_valid(raise_exception=True)
    email = form.validated_data["email"]

    # Same limits and same answer for an unknown email, so nobody can test who has an account.
    user = User.objects.filter(email=email, is_active=True).first()
    if user:
        challenge = send_otp(user, Purpose.RESET, client_ip(request))
    else:
        check_otp_limits(email, Purpose.RESET, client_ip(request))
        challenge = secrets.token_urlsafe(32)
    message = "If this email has an account, we sent a code to it."
    return Response({"challenge": challenge, "purpose": Purpose.RESET, "message": message})


@extend_schema(tags=["Account"], request=ResetSerializer, responses=MessageSerializer)
@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def password_reset(request):
    # The new password is checked first, so a weak one does not waste the code.
    form = ResetSerializer(data=request.data)
    form.is_valid(raise_exception=True)
    user = check_otp(form.validated_data["challenge"], Purpose.RESET, form.validated_data["code"])

    # Whoever was signed in with the old password is signed out.
    with transaction.atomic():
        user.set_password(form.validated_data["password"])
        user.save(update_fields=["password", "updated_at"])
        UserSession.objects.filter(user=user, revoked_at=None).update(revoked_at=timezone.now())
    return Response({"message": "Your password is changed. Please sign in."})


@extend_schema(tags=["Account"], request=None, responses=AccessSerializer)
@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def refresh(request):
    """Uses the HttpOnly `refresh_token` cookie."""
    check_origin(request)
    try:
        key = RefreshToken(request.COOKIES.get(settings.REFRESH_COOKIE, ""))["sid"]
    except (TokenError, KeyError) as error:
        raise ApiError(401, "Please sign in to continue.") from error

    session = (
        UserSession.objects.select_related("user")
        .filter(key=key, revoked_at=None, user__is_active=True)
        .first()
    )
    if not session:
        raise ApiError(401, "Please sign in to continue.")
    # Only this one column: a full save could undo a logout that happens at the same moment.
    session.last_used_at = timezone.now()
    session.save(update_fields=["last_used_at"])

    access = AccessToken()
    access["sid"] = session.key
    return Response({"access": str(access), "user": UserSerializer(session.user).data})


@extend_schema(tags=["Account"], request=None, responses=MessageSerializer)
@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
def logout(request):
    """Ends this session at once: its access token stops working too."""
    check_origin(request)
    try:
        key = RefreshToken(request.COOKIES.get(settings.REFRESH_COOKIE, ""))["sid"]
        UserSession.objects.filter(key=key, revoked_at=None).update(revoked_at=timezone.now())
    except (TokenError, KeyError):
        pass  # Already signed out. The answer is the same.
    response = Response({"message": "You are signed out."})
    response.delete_cookie(settings.REFRESH_COOKIE, path=COOKIE_PATH, samesite="Strict")
    return response


@extend_schema(tags=["Profile"], request=ProfileSerializer, responses=UserSerializer)
@api_view(["GET", "PATCH"])
@allow_roles("admin", "customer")
def me(request):
    if request.method == "PATCH":
        form = ProfileSerializer(data=request.data, context={"user": request.user})
        form.is_valid(raise_exception=True)
        for field, value in form.validated_data.items():
            setattr(request.user, field, value)
        request.user.save(update_fields=["full_name", "mobile", "updated_at"])
    return Response(UserSerializer(request.user).data)


@extend_schema(tags=["Profile"], request=ChangePasswordSerializer, responses=AccessSerializer)
@api_view(["POST"])
@allow_roles("admin", "customer")
def me_password(request):
    form = ChangePasswordSerializer(data=request.data)
    form.is_valid(raise_exception=True)
    user = request.user
    if not check_password_with_limit(user.email, user, form.validated_data["current_password"]):
        error = {"current_password": ["This is not your current password."]}
        raise ApiError(400, "Please check the highlighted fields.", errors=error)

    # Sign out everywhere, then give this browser a new session.
    with transaction.atomic():
        user.set_password(form.validated_data["new_password"])
        user.save(update_fields=["password", "updated_at"])
        UserSession.objects.filter(user=user, revoked_at=None).update(revoked_at=timezone.now())
        return start_session(request, user)
