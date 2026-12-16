"""The promises that only real threads on a real database can prove."""

import uuid

from django.core import mail
from django.core.cache import cache
from django.utils import timezone

from apps.accounts.models import EmailOtp
from apps.accounts.otp import check_otp, send_otp
from apps.catalog.models import AuditLog
from apps.core.errors import ApiError
from apps.orders.models import Order
from apps.payments.gateway import get_gateway
from apps.payments.models import WebhookEvent
from apps.payments.results import apply_payment_result
from apps.payments.tasks import expire_orders

from .conftest import checkout, client_for, fill_cart, last_code, make_product, make_user, run_together
from .test_payments import send_webhook, start_payment


def test_20_customers_5_items():
    product = make_product(stock=5)
    clients = []
    for number in range(1, 21):
        user = make_user(number)
        fill_cart(user, (product, 1))
        clients.append(client_for(user))

    answers = run_together(*[lambda c=client: checkout(c, "100.00").status_code for client in clients])

    product.refresh_from_db()
    assert sorted(answers) == [201] * 5 + [409] * 15
    assert product.stock == 0
    assert Order.objects.count() == 5
    assert AuditLog.objects.filter(stock_after__lt=0).count() == 0


def test_opposite_order_never_deadlocks():
    a, b = make_product("A", stock=500), make_product("B", stock=500)
    one, two = make_user(1), make_user(2)
    first, second = client_for(one), client_for(two)
    for _ in range(15):
        fill_cart(one, (a, 1), (b, 1))
        fill_cart(two, (b, 1), (a, 1))
        answers = run_together(lambda: checkout(first, "200.00"), lambda: checkout(second, "200.00"))
        assert [answer.status_code for answer in answers] == [201, 201]
    a.refresh_from_db()
    assert a.stock == 470


def test_same_checkout_10_times_at_once(customer):
    product = make_product(stock=10)
    fill_cart(customer.user, (product, 2))
    key = uuid.uuid4()

    answers = run_together(*[lambda: checkout(client_for(customer.user), "200.00", key)] * 10)

    product.refresh_from_db()
    assert sorted(answer.status_code for answer in answers) == [200] * 9 + [201]
    assert len({answer.json()["id"] for answer in answers}) == 1
    assert product.stock == 8


def test_cancel_and_expiry_at_once_give_stock_back_once(customer):
    product = make_product(stock=5)
    for _ in range(5):
        fill_cart(customer.user, (product, 3))
        order = checkout(customer.api, "300.00").json()
        Order.objects.filter(id=order["id"]).update(expires_at=timezone.now())
        run_together(lambda pk=order["id"]: customer.api.post(f"/api/orders/{pk}/cancel/"), expire_orders)
        product.refresh_from_db()
        assert product.stock == 5


def test_one_code_works_once_even_at_the_same_moment():
    user = make_user()

    def use(challenge, code):
        try:
            return check_otp(challenge, "login", code).id
        except ApiError:
            return None

    for _ in range(10):
        cache.clear()
        challenge = send_otp(user, "login", "127.0.0.1")
        code = last_code()
        answers = run_together(*[lambda c=challenge, code=code: use(c, code)] * 6)
        assert [answer for answer in answers if answer] == [user.id]


def test_wrong_codes_at_the_same_moment_are_all_counted():
    challenge = send_otp(make_user(), "login", "127.0.0.1")
    wrong = "000000" if last_code() != "000000" else "111111"
    body = {"challenge": challenge, "code": wrong}
    run_together(*[lambda: client_for(None).post("/api/auth/login/verify/", body)] * 12)
    assert EmailOtp.objects.get().attempts == 5


def test_one_payment_reported_many_times_at_once_counts_once(customer):
    """The browser, two webhooks and the background check, all at the same moment."""
    product = make_product(stock=100)
    for number in range(10):
        payment = start_payment(customer, product)
        entity = get_gateway().add_payment(payment, "captured")
        mail.outbox.clear()
        run_together(*[lambda p=payment.id, e=entity: apply_payment_result(p, e)] * 6)

        payment.refresh_from_db()
        assert (payment.status, payment.order.status) == ("captured", "paid")
        assert len([m for m in mail.outbox if m.subject.startswith("Payment received for")]) == 1
        product.refresh_from_db()
        assert product.stock == 99 - number


def test_one_failure_reported_many_times_at_once_gives_stock_back_once(customer):
    product = make_product(stock=10)
    for _ in range(10):
        payment = start_payment(customer, product, 4)
        entity = get_gateway().add_payment(payment, "failed")
        run_together(*[lambda p=payment.id, e=entity: apply_payment_result(p, e)] * 6)
        product.refresh_from_db()
        assert product.stock == 10


def test_same_webhook_at_the_same_moment_is_one_event(customer):
    payment = start_payment(customer, make_product(stock=5))
    entity = get_gateway().add_payment(payment, "captured")
    answers = run_together(*[lambda: send_webhook("payment.captured", entity).status_code] * 8)
    assert answers == [200] * 8
    assert WebhookEvent.objects.get().deliveries == 8
    assert len([m for m in mail.outbox if m.subject.startswith("Payment received for")]) == 1


def test_two_admins_change_stock_at_once(admin):
    product = make_product(stock=10)
    url = f"/api/admin/products/{product.id}/stock/"
    run_together(*[lambda: admin.api.post(url, {"change": 1, "reason": "Delivery"})] * 8)
    product.refresh_from_db()
    assert product.stock == 18
