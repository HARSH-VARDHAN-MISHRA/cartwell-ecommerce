"""Every row of the "what does this answer mean" table in apps/payments/results.py."""

import json
from datetime import timedelta
from unittest.mock import patch

import pytest
import requests
from django.core import mail
from django.utils import timezone

from apps.core.models import Alert
from apps.orders.models import Order
from apps.payments.gateway import SimulatedGateway, get_gateway, sign
from apps.payments.models import Payment, WebhookEvent
from apps.payments.tasks import expire_orders, refund_payment, requeue_lost_payment_work

from .conftest import checkout, client_for, fill_cart, make_product, make_user


def start_payment(customer, product, quantity=1):
    fill_cart(customer.user, (product, quantity))
    order = checkout(customer.api, str(int(float(product.price)) * quantity)).json()
    assert customer.api.post(f"/api/orders/{order['id']}/pay/").status_code == 200
    return Payment.objects.get(order=order["id"])


def send_webhook(event, entity, event_id="evt_1", secret="webhook-secret-for-tests", kind="payment"):
    body = json.dumps({"event": event, "payload": {kind: {"entity": entity}}})
    return client_for(None).post(
        "/api/payments/webhook/",
        body,
        content_type="application/json",
        headers={"X-Razorpay-Signature": sign(secret, body), "X-Razorpay-Event-Id": event_id},
    )


def subjects(text):
    return [message for message in mail.outbox if text in message.subject]


@pytest.fixture
def product():
    return make_product(stock=5)


@pytest.fixture
def payment(customer, product):
    return start_payment(customer, product, 2)


def state(payment, product):
    payment.refresh_from_db()
    product.refresh_from_db()
    return payment.status, Order.objects.get(id=payment.order_id).status, product.stock


def test_success_through_verify(customer, payment, product):
    entity = get_gateway().add_payment(payment, "captured")
    body = {
        "razorpay_order_id": payment.razorpay_order_id,
        "razorpay_payment_id": entity["id"],
        "razorpay_signature": sign("simulator-secret", f"{payment.razorpay_order_id}|{entity['id']}"),
    }
    answer = customer.api.post(f"/api/orders/{payment.order_id}/verify/", body)
    assert answer.json()["status"] == "paid"
    assert state(payment, product) == ("captured", "paid", 3)
    assert payment.verified_at and payment.raw["id"] == entity["id"]


def test_wrong_signatures_change_nothing(customer, payment, product):
    entity = get_gateway().add_payment(payment, "captured")
    body = {
        "razorpay_order_id": payment.razorpay_order_id,
        "razorpay_payment_id": entity["id"],
        "razorpay_signature": "0" * 64,
    }
    assert customer.api.post(f"/api/orders/{payment.order_id}/verify/", body).status_code == 400
    assert send_webhook("payment.captured", entity, secret="wrong").status_code == 400
    assert WebhookEvent.objects.count() == 0
    assert state(payment, product) == ("created", "pending_payment", 3)


def test_webhook_is_refused_without_a_secret(payment, settings):
    settings.RAZORPAY_WEBHOOK_SECRET = ""
    assert send_webhook("payment.captured", {}, secret="").status_code == 400


def test_signature_for_another_order_is_refused(customer, payment, product):
    """A real, signed, cheap payment must not pay for a different order."""
    other = start_payment(customer, make_product("CHEAP", price="1.00"))
    entity = get_gateway().add_payment(other, "captured")
    body = {
        "razorpay_order_id": payment.razorpay_order_id,
        "razorpay_payment_id": entity["id"],
        "razorpay_signature": sign("simulator-secret", f"{other.razorpay_order_id}|{entity['id']}"),
    }
    assert customer.api.post(f"/api/orders/{payment.order_id}/verify/", body).status_code == 400
    assert state(payment, product)[1] == "pending_payment"


def test_same_webhook_5_times(payment, product):
    entity = get_gateway().add_payment(payment, "captured")
    for _ in range(5):
        assert send_webhook("payment.captured", entity).status_code == 200
    event = WebhookEvent.objects.get()
    assert (event.deliveries, event.status) == (5, "processed")
    assert state(payment, product) == ("captured", "paid", 3)
    assert len(subjects("Payment received for")) == 1


def test_failed_gives_stock_back_and_pay_again_works(customer, payment, product):
    entity = get_gateway().add_payment(payment, "failed", error_description="Declined by the bank.")
    send_webhook("payment.failed", entity)
    assert state(payment, product) == ("failed", "payment_failed", 5)
    assert "Declined by the bank." in subjects("Payment failed for")[0].body

    assert customer.api.post(f"/api/orders/{payment.order_id}/pay/").status_code == 200
    second = Payment.objects.exclude(id=payment.id).get()
    assert state(second, product) == ("created", "pending_payment", 3)
    send_webhook("payment.captured", get_gateway().add_payment(second, "captured"), "evt_2")
    assert state(second, product) == ("captured", "paid", 3)


def test_pay_again_is_refused_when_stock_is_gone(customer, payment, product):
    send_webhook("payment.failed", get_gateway().add_payment(payment, "failed"))
    type(product).objects.update(stock=1)
    answer = customer.api.post(f"/api/orders/{payment.order_id}/pay/")
    assert answer.status_code == 409
    assert answer.json()["available"] == 1
    assert state(payment, product) == ("failed", "payment_failed", 1)


def test_late_failed_never_undoes_a_success(payment, product):
    entity = get_gateway().add_payment(payment, "captured")
    send_webhook("payment.captured", entity)
    send_webhook("payment.failed", {**entity, "status": "failed"}, "evt_2")
    send_webhook("payment.authorized", {**entity, "status": "authorized"}, "evt_3")
    assert state(payment, product) == ("captured", "paid", 3)


def test_pending_then_captured(customer, payment, product):
    entity = get_gateway().add_payment(payment, "authorized", settles_in=0)
    send_webhook("payment.authorized", {**entity, "status": "authorized"})
    assert state(payment, product) == ("pending", "pending_payment", 3)
    # A second payment while the first one is undecided could charge the customer twice.
    assert customer.api.post(f"/api/orders/{payment.order_id}/pay/").status_code == 409
    # The webhook never comes, so the browser asks us to look.
    customer.api.post(f"/api/orders/{payment.order_id}/refresh-payment/")
    assert state(payment, product) == ("captured", "paid", 3)


def test_late_success_takes_the_stock_again(payment, product):
    entity = get_gateway().add_payment(payment, "failed")
    send_webhook("payment.failed", entity)
    assert product.__class__.objects.get().stock == 5
    send_webhook("payment.captured", {**entity, "status": "captured"}, "evt_2")
    assert state(payment, product) == ("captured", "paid", 3)


def test_late_success_without_stock_is_refunded(payment, product):
    entity = get_gateway().add_payment(payment, "failed")
    send_webhook("payment.failed", entity)
    type(product).objects.update(stock=1)
    send_webhook("payment.captured", {**entity, "status": "captured"}, "evt_2")
    assert state(payment, product) == ("refunded", "payment_failed", 1)
    assert Alert.objects.filter(kind="late_payment").count() == 1
    assert len(subjects("We are refunding")) == 1


def test_money_for_a_cancelled_order_is_refunded(customer, payment, product):
    customer.api.post(f"/api/orders/{payment.order_id}/cancel/")
    send_webhook("payment.captured", get_gateway().add_payment(payment, "captured"))
    assert state(payment, product) == ("refunded", "cancelled", 5)


def test_old_payment_succeeds_while_a_new_one_is_open(customer, payment, product):
    entity = get_gateway().add_payment(payment, "failed")
    send_webhook("payment.failed", entity)
    customer.api.post(f"/api/orders/{payment.order_id}/pay/")
    second = Payment.objects.exclude(id=payment.id).get()

    send_webhook("payment.captured", {**entity, "status": "captured"}, "evt_2")
    assert state(payment, product) == ("captured", "paid", 3)
    # The customer then pays the second one too: the order stays paid, and that money goes back.
    send_webhook("payment.captured", get_gateway().add_payment(second, "captured"), "evt_3")
    assert state(second, product) == ("refunded", "paid", 3)


@pytest.mark.parametrize("wrong", [{"amount": 100}, {"currency": "USD"}])
def test_wrong_amount_is_not_paid(payment, product, wrong):
    entity = {**get_gateway().add_payment(payment, "captured"), **wrong}
    send_webhook("payment.captured", entity)
    send_webhook("order.paid", entity, "evt_2")
    assert state(payment, product)[1] == "pending_payment"
    assert Alert.objects.filter(kind="payment_mismatch").count() == 1


def test_cancel_a_paid_order_refunds_it_once(customer, payment, product):
    send_webhook("payment.captured", get_gateway().add_payment(payment, "captured"))
    with patch.object(
        SimulatedGateway, "refund", autospec=True, side_effect=SimulatedGateway.refund
    ) as refund:
        assert customer.api.post(f"/api/orders/{payment.order_id}/cancel/").json()["status"] == "cancelled"
        assert customer.api.post(f"/api/orders/{payment.order_id}/cancel/").status_code == 200
        refund_payment(payment.id)
    assert refund.call_count == 1
    assert state(payment, product) == ("refunded", "cancelled", 5)


def test_interrupted_refund_is_not_sent_twice(payment, product):
    entity = get_gateway().add_payment(payment, "captured", amount_refunded=20000)
    Payment.objects.filter(id=payment.id).update(status="refund_pending", razorpay_payment_id=entity["id"])
    with patch.object(SimulatedGateway, "refund") as refund:
        refund_payment(payment.id)
    refund.assert_not_called()
    assert state(payment, product)[0] == "refunded"


def test_refund_webhook_finishes_a_slow_refund(customer, payment, product):
    entity = get_gateway().add_payment(payment, "captured")
    send_webhook("payment.captured", entity)
    with patch.object(SimulatedGateway, "refund", return_value={"id": "rfnd_1", "status": "pending"}):
        customer.api.post(f"/api/orders/{payment.order_id}/cancel/")
    assert state(payment, product)[0] == "refund_pending"
    refund = {"id": "rfnd_1", "payment_id": entity["id"], "amount": 20000}
    send_webhook("refund.processed", refund, "evt_r", kind="refund")
    assert state(payment, product)[0] == "refunded"


# --- Expiry


def make_late(payment, minutes=1):
    Order.objects.filter(id=payment.order_id).update(expires_at=timezone.now() - timedelta(minutes=minutes))


def test_unpaid_order_expires_and_can_be_paid_again(customer, payment, product):
    expire_orders()
    assert state(payment, product)[1] == "pending_payment"  # not late yet
    make_late(payment)
    expire_orders()
    assert state(payment, product) == ("failed", "expired", 5)
    assert customer.api.post(f"/api/orders/{payment.order_id}/pay/").status_code == 200
    assert product.__class__.objects.get().stock == 3


def test_expiry_finds_a_payment_whose_webhook_was_lost(payment, product):
    get_gateway().add_payment(payment, "captured")
    make_late(payment)
    expire_orders()
    assert state(payment, product) == ("captured", "paid", 3)


def test_slow_payment_gets_one_more_hour(payment, product):
    get_gateway().add_payment(payment, "authorized")
    make_late(payment)
    expire_orders()
    assert state(payment, product) == ("pending", "pending_payment", 3)
    make_late(payment, 61)
    expire_orders()
    assert state(payment, product) == ("failed", "expired", 5)


def test_expiry_waits_while_razorpay_is_down(payment, product):
    make_late(payment)
    with patch.object(SimulatedGateway, "fetch_order_payments", side_effect=requests.ConnectionError):
        expire_orders()
    assert state(payment, product)[1] == "pending_payment"


def test_lost_webhook_task_is_found_again(payment, product):
    entity = get_gateway().add_payment(payment, "captured")
    event = WebhookEvent.objects.create(
        event_id="evt_lost",
        event_type="payment.captured",
        payload={"payload": {"payment": {"entity": entity}}},
    )
    WebhookEvent.objects.filter(id=event.id).update(updated_at=timezone.now() - timedelta(minutes=11))
    requeue_lost_payment_work()
    assert state(payment, product)[1] == "paid"


def test_razorpay_down_when_starting_a_payment(customer, product):
    fill_cart(customer.user, (product, 1))
    order = checkout(customer.api, "100").json()
    with patch.object(SimulatedGateway, "create_order", side_effect=requests.Timeout):
        assert customer.api.post(f"/api/orders/{order['id']}/pay/").status_code == 503
    assert customer.api.post(f"/api/orders/{order['id']}/pay/").status_code == 200
    assert Payment.objects.count() == 1


def test_simulator_is_a_404_when_real_keys_are_used(customer, payment, settings):
    settings.PAYMENT_SIMULATOR = False
    body = {"razorpay_order_id": payment.razorpay_order_id, "outcome": "success"}
    assert customer.api.post("/api/payments/simulator/", body).status_code == 404


def test_another_customer_cannot_touch_the_payment(payment):
    stranger = client_for(make_user(2))
    for action in ("pay", "refresh-payment", "cancel"):
        assert stranger.post(f"/api/orders/{payment.order_id}/{action}/").status_code == 404
    body = {"razorpay_order_id": payment.razorpay_order_id, "outcome": "success"}
    assert stranger.post("/api/payments/simulator/", body).status_code == 404
