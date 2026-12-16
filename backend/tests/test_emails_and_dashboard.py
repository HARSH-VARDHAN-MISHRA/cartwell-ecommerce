import smtplib
from datetime import timedelta
from unittest.mock import patch

from django.core import mail
from django.utils import timezone

from apps.core.models import Alert
from apps.emails.models import EmailLog
from apps.emails.queue import queue_email
from apps.emails.tasks import requeue_lost_emails, send_email
from apps.orders.models import Order
from apps.payments.models import Payment

from .conftest import checkout, client_for, fill_cart, make_product, make_user

SEND = "django.core.mail.EmailMultiAlternatives.send"


def test_temporary_failure_is_retried():
    with patch(SEND, side_effect=[ConnectionRefusedError("down"), smtplib.SMTPServerDisconnected(), 1]):
        email = queue_email("welcome", {"name": "Asha"}, to="a@example.com")
    email.refresh_from_db()
    assert (email.status, email.attempts) == ("sent", 3)


def test_gives_up_after_five_tries_then_admin_can_retry(admin):
    with patch(SEND, side_effect=ConnectionRefusedError("down")):
        email = queue_email("welcome", {"name": "Asha"}, to="a@example.com")
    email.refresh_from_db()
    assert (email.status, email.attempts) == ("failed", 5)
    assert "ConnectionRefusedError" in email.last_error
    assert Alert.objects.get().kind == "email_failed"

    url = f"/api/admin/emails/{email.id}/retry/"
    assert admin.api.post(url).status_code == 200
    email.refresh_from_db()
    assert (email.status, len(mail.outbox)) == ("sent", 1)
    assert admin.api.post(url).status_code == 409


def test_permanent_failure_is_not_retried():
    refused = smtplib.SMTPRecipientsRefused({"a@example.com": (550, b"No such user")})
    with patch(SEND, side_effect=refused):
        email = queue_email("welcome", {"name": "Asha"}, to="a@example.com")
    email.refresh_from_db()
    assert (email.status, email.attempts) == ("failed", 1)


def test_an_expired_code_is_not_sent():
    email = queue_email(
        "login_otp",
        {"name": "Asha", "code": "123456", "minutes": 5},
        to="a@example.com",
        send_before=timezone.now() - timedelta(seconds=1),
    )
    email.refresh_from_db()
    assert (email.status, email.body, mail.outbox) == ("dropped", "", [])


def test_redis_down_does_not_break_checkout_and_the_email_is_found_later(customer):
    fill_cart(customer.user, (make_product(), 1))
    with patch.object(send_email, "delay", side_effect=ConnectionError("redis is down")):
        assert checkout(customer.api, "100").status_code == 201
    assert EmailLog.objects.filter(status="queued").count() == 2
    requeue_lost_emails()
    assert mail.outbox == []  # too early: it may still be on its way
    EmailLog.objects.update(updated_at=timezone.now() - timedelta(minutes=11))
    requeue_lost_emails()
    assert len(mail.outbox) == 2


def test_html_in_a_name_is_escaped():
    queue_email("welcome", {"name": "<script>x</script>"}, to="a@example.com")
    html = mail.outbox[0].alternatives[0][0]
    assert "<script>" not in html and "&lt;script&gt;" in html


def test_dashboard_numbers(admin, customer, django_assert_max_num_queries):
    a = make_product("A", stock=10)
    make_product("B", stock=2, low_stock_at=5)
    for user, refunded in ((customer.user, False), (make_user(2), True)):
        fill_cart(user, (a, 1))
        order = checkout(client_for(user), "100").json()
        Order.objects.filter(id=order["id"]).update(status="cancelled" if refunded else "paid")
        Payment.objects.create(
            order_id=order["id"],
            amount="100",
            status="refunded" if refunded else "captured",
            verified_at=timezone.now(),
        )

    with django_assert_max_num_queries(20):
        data = admin.api.get("/api/admin/dashboard/").json()
    assert data["total_customers"] == 2
    assert data["total_products"] == 2
    assert data["available_stock"] == 10  # 8 of A and 2 of B
    assert data["revenue"] == "100.00"  # the refunded payment is not counted
    assert data["revenue_by_day"][-1]["total"] == "100.00" and len(data["revenue_by_day"]) == 14
    assert data["orders_by_status"]["paid"] == 1 and data["orders_by_status"]["expired"] == 0
    assert data["payments_by_status"]["refunded"] == 1
    assert [row["sku"] for row in data["low_stock"]] == ["B"]
    assert len(data["recent_orders"]) == 2 and len(data["recent_stock_logs"]) == 2
    assert len(data["recent_emails"]) == 4
