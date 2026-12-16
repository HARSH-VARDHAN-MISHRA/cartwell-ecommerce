import logging
from datetime import timedelta

from celery import shared_task
from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.core.models import Alert
from apps.core.retry import MAX_TRIES, is_temporary, wait_seconds
from apps.emails.queue import queue_email

from .gateway import get_gateway
from .models import Payment, WebhookEvent

# `results` and `orders` import this file, so they are imported inside the tasks.

logger = logging.getLogger(__name__)
Status = Payment.Status


@shared_task(bind=True, max_retries=MAX_TRIES - 1)
def process_webhook(self, event_id):
    from .results import apply_payment_result

    event = WebhookEvent.objects.get(id=event_id)
    if event.status == WebhookEvent.Status.PROCESSED:
        return

    note = ""
    try:
        content = event.payload["payload"]
        if event.event_type.startswith("refund."):
            entity = content["refund"]["entity"]
            payment = Payment.objects.filter(razorpay_payment_id=entity["payment_id"]).first()
            if not payment:
                note = "No payment here matches this event."
            elif event.event_type == "refund.processed" and entity["amount"] >= payment.paise:
                mark_refunded(payment.id, entity["id"])
            elif event.event_type == "refund.failed":
                message = f"Razorpay could not refund payment {payment.razorpay_payment_id}."
                Alert.open_once(Alert.Kind.REFUND_FAILED, message, order=payment.order)
        elif "payment" in content:
            entity = content["payment"]["entity"]
            payment = Payment.objects.filter(razorpay_order_id=entity.get("order_id") or "").first()
            if payment:
                apply_payment_result(payment.id, entity)
            else:
                note = "No payment here matches this event."
        else:
            note = "This event type is not used."
    except Exception as error:
        if is_temporary(error) and self.request.retries < self.max_retries:
            raise self.retry(countdown=wait_seconds(self.request.retries)) from error
        logger.exception("Webhook %s failed", event.event_id)
        event.status = WebhookEvent.Status.FAILED
        event.error = f"{type(error).__name__}: {error}"[:500]
        event.save(update_fields=["status", "error", "updated_at"])
        Alert.objects.create(
            kind=Alert.Kind.WEBHOOK_FAILED, message=f"Webhook {event.event_id} could not be processed."
        )
        return

    event.status = WebhookEvent.Status.PROCESSED
    event.error = note
    event.save(update_fields=["status", "error", "updated_at"])


def mark_refunded(payment_id, refund_id):
    """Used by the refund task and by the refund webhook. Only the first one counts."""
    with transaction.atomic():
        payment = Payment.objects.select_for_update(of=("self",)).select_related("order").get(id=payment_id)
        if payment.status == Status.REFUNDED:
            return
        payment.status = Status.REFUNDED
        payment.refund_id = refund_id
        payment.save(update_fields=["status", "refund_id", "updated_at"])
        context = {"order": payment.order, "amount": payment.amount, "status": "refunded"}
        queue_email("admin_payment_update", context, order=payment.order)


@shared_task(bind=True, max_retries=MAX_TRIES - 1)
def refund_payment(self, payment_id):
    payment = Payment.objects.select_related("order").get(id=payment_id)
    if payment.status != Status.REFUND_PENDING:
        return
    gateway = get_gateway()
    try:
        # Look first. If an earlier run was cut off after refunding, do not refund again.
        # (Razorpay also refuses to refund more than was paid.)
        remote = gateway.fetch_payment(payment.razorpay_payment_id)
        if (remote.get("amount_refunded") or 0) >= payment.paise:
            mark_refunded(payment.id, payment.refund_id)
            return
        refund = gateway.refund(payment)
    except Exception as error:
        if is_temporary(error) and self.request.retries < self.max_retries:
            raise self.retry(countdown=wait_seconds(self.request.retries)) from error
        logger.exception("Refund of payment %s failed", payment_id)
        message = f"{payment.order.number}: the refund of Rs {payment.amount} failed. Check Razorpay."
        Alert.open_once(Alert.Kind.REFUND_FAILED, message, order=payment.order)
        return

    if refund["status"] == "processed":
        mark_refunded(payment.id, refund["id"])
    else:
        # The bank needs time. The refund.processed webhook finishes this.
        Payment.objects.filter(id=payment_id).update(refund_id=refund["id"], updated_at=timezone.now())


@shared_task
def expire_orders():
    """Give stock back from orders that were not paid in time. Runs every minute."""
    from apps.orders.actions import release_stock
    from apps.orders.models import Order

    from .results import sync_payment

    late = Order.objects.filter(status=Order.Status.PENDING_PAYMENT, expires_at__lt=timezone.now())
    for order_id in list(late.values_list("id", flat=True)[:200]):
        try:
            # 1. Ask Razorpay first, with no lock held: the money may have arrived.
            waiting = False
            payment = Payment.objects.filter(order=order_id, status__in=Payment.OPEN).first()
            if payment:
                try:
                    sync_payment(payment)
                    payment.refresh_from_db()
                    waiting = payment.status == Status.PENDING
                except Exception as error:
                    if not is_temporary(error):
                        raise
                    waiting = True  # Razorpay is down. We do not know, so do not decide yet.

            with transaction.atomic():
                # 2. Lock it and look again: a payment or a cancel may have been faster.
                order = Order.objects.select_for_update().get(id=order_id)
                now = timezone.now()
                if order.status != Order.Status.PENDING_PAYMENT or order.expires_at > now:
                    continue
                # 3. A slow payment gets up to one hour more.
                longest_wait = timedelta(minutes=settings.PENDING_PAYMENT_MAX_MINUTES)
                if waiting and now - order.expires_at < longest_wait:
                    continue
                # 4. Expire it.
                order.status = Order.Status.EXPIRED
                order.save(update_fields=["status", "updated_at"])
                order.payments.filter(status__in=Payment.OPEN).update(
                    status=Status.FAILED, error_description="Not paid in time."
                )
                release_stock(order, f"{order.number} expired")
        except Exception:
            # One broken order must not stop the others.
            logger.exception("Could not expire order %s", order_id)


@shared_task
def requeue_lost_payment_work():
    """Find webhooks and refunds whose task was lost, for example because Redis was down."""
    old = timezone.now() - timedelta(minutes=10)
    events = WebhookEvent.objects.filter(status=WebhookEvent.Status.RECEIVED, updated_at__lt=old)
    for event_id in events.values_list("id", flat=True)[:500]:
        process_webhook.delay(event_id)

    # A refund that already failed waits for an administrator to resolve its alert.
    failed = Alert.objects.filter(kind=Alert.Kind.REFUND_FAILED, resolved_at=None, order__isnull=False)
    refunds = Payment.objects.filter(status=Status.REFUND_PENDING, updated_at__lt=old)
    refunds = refunds.exclude(order__in=failed.values("order"))
    for payment_id in refunds.values_list("id", flat=True)[:500]:
        refund_payment.delay(payment_id)
