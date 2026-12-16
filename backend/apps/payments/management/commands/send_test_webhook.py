import json
import secrets

import requests
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from apps.orders.models import Order
from apps.payments.gateway import sign

EVENTS = {"payment.authorized": "authorized", "payment.captured": "captured", "payment.failed": "failed"}


class Command(BaseCommand):
    help = "Send a signed, fake Razorpay webhook to this app, to show how repeats are handled."

    def add_arguments(self, parser):
        parser.add_argument("--order", required=True, help="The order number, such as CW-00032")
        parser.add_argument("--event", choices=EVENTS, default="payment.captured")
        parser.add_argument("--times", type=int, default=1, help="Deliver the same event this many times")
        parser.add_argument("--bad-signature", action="store_true")
        parser.add_argument("--url", default="http://localhost:8000")

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("This command only runs with DEBUG on.")
        order = Order.objects.filter(id=options["order"].upper().removeprefix("CW-")).first()
        payment = order and order.payments.exclude(razorpay_order_id=None).first()
        if not payment:
            raise CommandError("This order has no started payment. Press 'Pay' on the order page first.")

        failed = options["event"] == "payment.failed"
        entity = {
            "id": payment.razorpay_payment_id or f"pay_test_{secrets.token_hex(7)}",
            "order_id": payment.razorpay_order_id,
            "amount": payment.paise,
            "currency": payment.currency,
            "status": EVENTS[options["event"]],
            "method": "upi",
            "error_code": "BAD_REQUEST_ERROR" if failed else None,
            "error_description": "Payment declined (test webhook)." if failed else None,
        }
        body = json.dumps({"event": options["event"], "payload": {"payment": {"entity": entity}}})
        secret = "wrong" if options["bad_signature"] else settings.RAZORPAY_WEBHOOK_SECRET
        headers = {
            "Content-Type": "application/json",
            "X-Razorpay-Signature": sign(secret, body),
            "X-Razorpay-Event-Id": f"evt_test_{secrets.token_hex(7)}",
        }
        for number in range(1, options["times"] + 1):
            answer = requests.post(
                f"{options['url']}/api/payments/webhook/", data=body, headers=headers, timeout=10
            )
            self.stdout.write(f"Delivery {number}: {answer.status_code} {answer.text}")
