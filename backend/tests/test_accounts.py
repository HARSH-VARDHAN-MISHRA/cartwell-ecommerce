from datetime import timedelta

import pytest
from django.core import mail
from django.core.cache import cache
from django.utils import timezone

from apps.accounts.models import EmailOtp, User, UserSession
from apps.emails.models import EmailLog

from .conftest import client_for, last_code, make_user

PERSON = {
    "full_name": "Asha Rao",
    "email": "Asha@Example.com",
    "mobile": "+91 98765 43210",
    "password": "correct-horse-9",
}
LOGIN_COOLDOWN = "otp:cooldown:login:customer1@example.com"


@pytest.fixture
def api():
    return client_for(None)


def register(api, **changes):
    return api.post("/api/auth/register/", {**PERSON, **changes})


def login(api, email="customer1@example.com", password="correct-horse-9"):
    return api.post("/api/auth/login/", {"email": email, "password": password})


def test_register_verify_and_emails(api):
    answer = register(api)
    assert answer.status_code == 201
    user = User.objects.get()
    assert (user.email, user.mobile) == ("asha@example.com", "9876543210")
    assert (user.is_active, user.role) == (False, "customer")

    body = {"challenge": answer.json()["challenge"], "code": last_code()}
    done = api.post("/api/auth/register/verify/", body)
    assert done.status_code == 200
    assert done.json()["user"]["email"] == "asha@example.com"
    user.refresh_from_db()
    assert user.is_active and user.email_verified_at
    assert [message.to[0] for message in mail.outbox] == [
        "asha@example.com",  # the code
        "asha@example.com",  # welcome
        "admin@cartwell.example",  # new customer
    ]


def test_role_in_the_request_is_ignored(api, customer):
    register(api, role="admin", is_active=True)
    user = User.objects.get(email="asha@example.com")
    assert user.role == "customer" and not user.is_active
    customer.api.patch("/api/auth/me/", {"role": "admin", "email": "x@example.com"})
    customer.user.refresh_from_db()
    assert (customer.user.role, customer.user.email) == ("customer", "customer1@example.com")


def test_register_again_before_verifying_replaces_the_details(api):
    first = register(api).json()["challenge"]
    old_code = last_code()
    cache.clear()  # the minute has passed
    register(api, full_name="Asha R")
    assert User.objects.get().full_name == "Asha R"
    answer = api.post("/api/auth/register/verify/", {"challenge": first, "code": old_code})
    assert answer.status_code == 400


def test_register_errors_name_the_field(api, customer):
    errors = register(api, email="nope", mobile="12345", password="12345678").json()["errors"]
    assert set(errors) == {"email", "mobile", "password"}
    errors = register(api, email=customer.user.email, mobile=customer.user.mobile).json()["errors"]
    assert set(errors) == {"email", "mobile"}


def test_two_step_login(api, customer):
    first = login(api)
    assert "access" not in first.json()
    body = {"challenge": first.json()["challenge"], "code": last_code()}
    answer = api.post("/api/auth/login/verify/", body)
    cookie = answer.cookies["refresh_token"]
    assert cookie["httponly"] and cookie["samesite"] == "Strict" and cookie["path"] == "/api/auth/"
    assert "refresh" not in answer.json()
    # The same code again is refused.
    assert api.post("/api/auth/login/verify/", body).status_code == 400


def test_wrong_email_and_wrong_password_look_the_same(api, customer):
    assert login(api, password="wrong").json() == login(api, email="nobody@example.com").json()


def test_five_wrong_passwords_lock_the_login(api, customer):
    for _ in range(5):
        assert login(api, password="wrong").status_code == 400
    assert login(api).status_code == 429


def test_code_expires(api, customer):
    body = {"challenge": login(api).json()["challenge"], "code": last_code()}
    EmailOtp.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
    answer = api.post("/api/auth/login/verify/", body)
    assert answer.status_code == 400 and "expired" in answer.json()["message"]


def test_five_wrong_codes_end_the_challenge(api, customer):
    challenge, code = login(api).json()["challenge"], last_code()
    wrong = "000000" if code != "000000" else "111111"
    for left in (4, 3, 2, 1, 0):
        answer = api.post("/api/auth/login/verify/", {"challenge": challenge, "code": wrong})
        assert f" {left} " in answer.json()["message"]
    # Even the right code does not work now.
    answer = api.post("/api/auth/login/verify/", {"challenge": challenge, "code": code})
    assert answer.status_code == 400


def test_a_code_only_works_for_its_own_purpose(api, customer):
    body = {"challenge": login(api).json()["challenge"], "code": last_code(), "password": "another-horse-9"}
    assert api.post("/api/auth/password/reset/", body).status_code == 400


def test_resend_waits_a_minute_and_ends_the_old_code(api, customer):
    challenge, code = login(api).json()["challenge"], last_code()
    answer = api.post("/api/auth/otp/resend/", {"challenge": challenge})
    assert answer.status_code == 429
    assert 0 < answer.json()["retry_after"] <= 60 and answer["Retry-After"]

    cache.delete(LOGIN_COOLDOWN)
    new = api.post("/api/auth/otp/resend/", {"challenge": challenge}).json()["challenge"]
    assert api.post("/api/auth/login/verify/", {"challenge": challenge, "code": code}).status_code == 400
    body = {"challenge": new, "code": last_code()}
    assert api.post("/api/auth/login/verify/", body).status_code == 200


def test_five_codes_an_hour(api, customer):
    for _ in range(5):
        cache.delete(LOGIN_COOLDOWN)
        assert login(api).status_code == 200
    cache.delete(LOGIN_COOLDOWN)
    assert login(api).status_code == 429


def test_code_is_not_kept_anywhere(api, customer, admin):
    login(api)
    assert last_code() not in EmailOtp.objects.get().code_hash
    assert (EmailLog.objects.get().body, EmailLog.objects.get().html) == ("", "")
    assert "Hidden" in admin.api.get("/api/admin/emails/").json()["results"][0]["body"]


def test_forgot_password_does_not_reveal_accounts(api, customer):
    known = api.post("/api/auth/password/forgot/", {"email": customer.user.email}).json()
    unknown = api.post("/api/auth/password/forgot/", {"email": "nobody@example.com"}).json()
    assert known["message"] == unknown["message"]
    assert len(known["challenge"]) == len(unknown["challenge"])
    assert len(mail.outbox) == 1

    # A wrong code and the cooldown also look the same for both.
    wrong = "000000" if last_code() != "000000" else "111111"
    answers = []
    for challenge in (known["challenge"], unknown["challenge"]):
        body = {"challenge": challenge, "code": wrong, "password": "another-horse-9"}
        answers.append(api.post("/api/auth/password/reset/", body).json())
    assert answers[0] == answers[1]
    assert api.post("/api/auth/password/forgot/", {"email": "nobody@example.com"}).status_code == 429


def test_reset_password_signs_out_everywhere(api, customer):
    challenge = api.post("/api/auth/password/forgot/", {"email": customer.user.email}).json()["challenge"]
    body = {"challenge": challenge, "code": last_code(), "password": "123"}
    assert api.post("/api/auth/password/reset/", body).status_code == 400  # weak: the code is not used up
    assert api.post("/api/auth/password/reset/", {**body, "password": "another-horse-9"}).status_code == 200
    assert customer.api.get("/api/auth/me/").status_code == 401
    assert login(api).status_code == 400
    assert login(api, password="another-horse-9").status_code == 200


def test_refresh_and_logout(api, customer):
    body = {"challenge": login(api).json()["challenge"], "code": last_code()}
    access = api.post("/api/auth/login/verify/", body).json()["access"]
    assert api.post("/api/auth/refresh/").json()["access"]
    assert api.post("/api/auth/refresh/", headers={"Origin": "https://evil.example"}).status_code == 403

    api.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
    assert api.get("/api/auth/me/").status_code == 200
    copied_cookie = api.cookies["refresh_token"].value
    assert api.post("/api/auth/logout/").status_code == 200
    # The access token stops at once, and a copied cookie is worth nothing.
    assert api.get("/api/auth/me/").status_code == 401
    api.cookies["refresh_token"] = copied_cookie
    assert api.post("/api/auth/refresh/").status_code == 401


def test_change_password_keeps_only_this_browser(customer):
    other = client_for(customer.user)
    body = {"current_password": "wrong", "new_password": "another-horse-9"}
    assert "current_password" in customer.api.post("/api/auth/me/password/", body).json()["errors"]
    body["current_password"] = "correct-horse-9"
    assert customer.api.post("/api/auth/me/password/", body).status_code == 200
    assert other.get("/api/auth/me/").status_code == 401
    assert UserSession.objects.filter(revoked_at=None).count() == 1


def test_switching_a_customer_off_signs_them_out(api, admin, customer):
    url = f"/api/admin/customers/{customer.user.id}/"
    assert admin.api.patch(url, {"is_active": False}).json()["is_active"] is False
    assert customer.api.get("/api/auth/me/").status_code == 401
    assert login(api).status_code == 403
    # An administrator is not a customer, so this address cannot lock one out.
    assert admin.api.patch(f"/api/admin/customers/{admin.user.id}/", {"is_active": False}).status_code == 404


def test_unverified_login_goes_back_to_verification(api):
    register(api)
    cache.clear()
    assert login(api, "asha@example.com").json()["purpose"] == "register"


def test_customer_list(admin, customer):
    make_user(2)
    rows = admin.api.get("/api/admin/customers/", {"search": "customer2"}).json()
    assert rows["count"] == 1 and rows["results"][0]["total_spent"] == "0.00"
