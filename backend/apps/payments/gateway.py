"""The only code that talks to Razorpay. Never call it while a database transaction is open."""

import hashlib
import hmac
import secrets
import time

import razorpay
from django.conf import settings
from django.core.cache import cache

from .models import Payment

TIMEOUT = 10  # seconds


def sign(secret, message):
    """HMAC-SHA256, the way Razorpay signs both checkout results and webhooks."""
    message = message if isinstance(message, bytes) else message.encode()
    return hmac.new(secret.encode(), message, hashlib.sha256).hexdigest()


class RazorpayGateway:
    def __init__(self):
        self.key_id = settings.RAZORPAY_KEY_ID
        self.secret = settings.RAZORPAY_KEY_SECRET
        self.client = razorpay.Client(auth=(self.key_id, self.secret))

    def create_order(self, payment):
        data = {
            "amount": payment.paise,
            "currency": payment.currency,
            "receipt": payment.order.number,
            "payment_capture": 1,
        }
        return self.client.order.create(data, timeout=TIMEOUT)["id"]

    def fetch_payment(self, payment_id):
        return self.client.payment.fetch(payment_id, timeout=TIMEOUT)

    def fetch_order_payments(self, razorpay_order_id):
        return self.client.order.payments(razorpay_order_id, timeout=TIMEOUT)["items"]

    def refund(self, payment):
        data = {"amount": payment.paise}
        return self.client.payment.refund(payment.razorpay_payment_id, data, timeout=TIMEOUT)


class SimulatedGateway:
    """Plays the part of Razorpay when there are no keys. Only possible with DEBUG on.

    It answers in Razorpay's own format and signs like Razorpay does, so every other line
    of the payment code is the real one. The tests use it too.
    """

    KEEP = 7 * 24 * 3600
    key_id = "simulator"
    secret = "simulator-secret"  # not a secret: it protects nothing real

    def create_order(self, payment):
        return f"order_sim_{secrets.token_hex(7)}"

    def add_payment(self, payment, status, settles_in=None, **details):
        """What a customer does in the payment window: pay, fail, or start a slow payment."""
        entity = {
            "id": f"pay_sim_{secrets.token_hex(7)}",
            "entity": "payment",
            "order_id": payment.razorpay_order_id,
            "amount": payment.paise,
            "currency": payment.currency,
            "status": status,
            "method": "card",
            "amount_refunded": 0,
            "error_code": None,
            "error_description": None,
            **details,
        }
        if settles_in is not None:
            entity["settles_at"] = time.time() + settles_in
        self.save(entity)
        ids = cache.get(f"sim:order:{payment.razorpay_order_id}", [])
        cache.set(f"sim:order:{payment.razorpay_order_id}", [*ids, entity["id"]], self.KEEP)
        return entity

    def save(self, entity):
        cache.set(f"sim:payment:{entity['id']}", entity, self.KEEP)

    def fetch_payment(self, payment_id):
        entity = cache.get(f"sim:payment:{payment_id}")
        if not entity:
            # Made by seed_demo or send_test_webhook, or the cache was cleared.
            payment = Payment.objects.get(razorpay_payment_id=payment_id)
            entity = {
                "id": payment_id,
                "order_id": payment.razorpay_order_id,
                "amount": payment.paise,
                "currency": payment.currency,
                "status": "captured",
                "method": payment.method,
                "amount_refunded": 0,
            }
        if entity.get("settles_at", float("inf")) < time.time():
            entity["status"] = "captured"
            entity.pop("settles_at")
            self.save(entity)
        return entity

    def fetch_order_payments(self, razorpay_order_id):
        return [self.fetch_payment(pk) for pk in cache.get(f"sim:order:{razorpay_order_id}", [])]

    def refund(self, payment):
        entity = self.fetch_payment(payment.razorpay_payment_id)
        entity.update(status="refunded", amount_refunded=payment.paise)
        self.save(entity)
        return {"id": f"rfnd_sim_{secrets.token_hex(7)}", "status": "processed"}


def get_gateway():
    return SimulatedGateway() if settings.PAYMENT_SIMULATOR else RazorpayGateway()
