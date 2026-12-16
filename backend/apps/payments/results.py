from django.db import transaction
from django.utils import timezone

from apps.catalog.stock import OutOfStock, change_stock
from apps.core.models import Alert
from apps.emails.queue import queue_email
from apps.orders.actions import release_stock
from apps.orders.models import Order

from .gateway import get_gateway
from .models import Payment
from .tasks import refund_payment

Status = Payment.Status


def sync_payment(payment):
    """Ask Razorpay what happened to a payment, and apply the answer. No lock is held while asking."""
    if not payment.razorpay_order_id:
        return  # The payment window was never opened, so there is nothing to ask.
    results = get_gateway().fetch_order_payments(payment.razorpay_order_id)
    if results:
        # One Razorpay order can have several tries. The best one counts.
        best_first = ["captured", "refunded", "authorized", "created", "failed"]
        result = min(results, key=lambda entity: best_first.index(entity["status"]))
        apply_payment_result(payment.id, result)


def apply_payment_result(payment_id, result):
    """The one place that decides what an answer from Razorpay means.

    The browser, the webhook and the background check all come here, in any order and any
    number of times. The rows are locked and read again first, so each result counts once.
    """
    with transaction.atomic():
        # Lock order, always the same: order, then payment, then products.
        order_id = Payment.objects.values_list("order_id", flat=True).get(id=payment_id)
        order = Order.objects.select_for_update(of=("self",)).select_related("customer").get(id=order_id)
        payment = Payment.objects.select_for_update().get(id=payment_id)
        outcome = result["status"]

        # A finished payment stays finished: this is a duplicate, or a late "failed".
        if payment.status in (Status.CAPTURED, Status.REFUND_PENDING, Status.REFUNDED):
            return
        # A failed payment can still succeed (UPI does this), but nothing else can change it.
        if payment.status == Status.FAILED and outcome != "captured":
            return

        payment.razorpay_payment_id = result["id"]
        payment.method = result.get("method") or ""
        payment.error_code = (result.get("error_code") or "")[:80]
        payment.error_description = (result.get("error_description") or "")[:300]
        payment.raw = result

        # --- Not decided yet: keep waiting.
        if outcome in ("created", "authorized"):
            payment.status = Status.PENDING
            payment.save()
            return

        # --- Failed: give the stock back.
        if outcome in ("failed", "refunded"):
            payment.status = Status.FAILED if outcome == "failed" else Status.REFUNDED
            payment.save()
            if order.status == Order.Status.PENDING_PAYMENT:
                order.status = Order.Status.PAYMENT_FAILED
                order.save(update_fields=["status", "updated_at"])
                release_stock(order, f"Payment failed for {order.number}")
                reason = payment.error_description or "The bank did not give a reason."
                context = {"order": order, "reason": reason}
                queue_email("payment_failed", context, to=order.customer.email, order=order)
                tell_admin(order, payment, "failed", reason)
            return

        # --- Captured, but not what we asked for: a person must look at it.
        if result["amount"] != payment.paise or result["currency"] != payment.currency:
            payment.save()
            Alert.open_once(
                Alert.Kind.PAYMENT_MISMATCH,
                f"{order.number}: expected Rs {payment.amount}, but Razorpay captured "
                f"{result['amount'] / 100:.2f} {result['currency']}. The order is not marked as paid.",
                order=order,
            )
            return

        # --- Captured.
        payment.status = Status.CAPTURED
        payment.verified_at = timezone.now()
        payment.save()

        # Late success: the stock was given back already, so try to take it again.
        if order.status in (Order.Status.PAYMENT_FAILED, Order.Status.EXPIRED):
            try:
                with transaction.atomic():
                    changes = {item.product_id: -item.quantity for item in order.items.all()}
                    change_stock(changes, f"Late payment for {order.number}", order=order)
                order.stock_held = True
                order.status = Order.Status.PENDING_PAYMENT
            except OutOfStock:
                pass

        if order.status == Order.Status.PENDING_PAYMENT:
            order.status = Order.Status.PAID
            order.paid_at = timezone.now()
            order.save()
            # If "Pay again" opened another payment meanwhile, it is not needed any more.
            order.payments.filter(status__in=Payment.OPEN).update(
                status=Status.FAILED, error_description="The order was paid by another payment."
            )
            queue_email("payment_success", {"order": order}, to=order.customer.email, order=order)
            tell_admin(order, payment, "received")
            return

        # The order is cancelled, already paid, or its stock is gone: send the money back.
        payment.status = Status.REFUND_PENDING
        payment.save()
        Alert.open_once(
            Alert.Kind.LATE_PAYMENT,
            f"{order.number} is {order.get_status_display().lower()}, but a payment of "
            f"Rs {payment.amount} arrived. It is being refunded.",
            order=order,
        )
        context = {"order": order, "amount": payment.amount}
        queue_email("refund_started", context, to=order.customer.email, order=order)
        tell_admin(order, payment, "refund started", "It arrived too late to be used.")
        transaction.on_commit(lambda: refund_payment.delay(payment.id), robust=True)


def tell_admin(order, payment, status, reason=""):
    context = {"order": order, "amount": payment.amount, "status": status, "reason": reason}
    queue_email("admin_payment_update", context, order=order)
