from django.urls import path

from . import views

urlpatterns = [
    path("register/", views.register),
    path("register/verify/", views.register_verify),
    path("login/", views.login),
    path("login/verify/", views.login_verify),
    path("otp/resend/", views.otp_resend),
    path("password/forgot/", views.password_forgot),
    path("password/reset/", views.password_reset),
    path("refresh/", views.refresh),
    path("logout/", views.logout),
    path("me/", views.me),
    path("me/password/", views.me_password),
]
