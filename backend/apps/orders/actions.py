from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone

from apps.catalog.stock import change_stock
from apps.core.errors import ApiError
from apps.emails.queue import queue_email
from apps.payments.models import Payment
from apps.payments.tasks import refund_payment

from .models import Order


def release_stock(order, reason, actor=None):
    """Give an order's stock back, once. The caller has locked the order in a transaction."""
    if not order.stock_held:
        return
    changes = {item.product_id: item.quantity for item in order.items.all()}
    change_stock(changes, reason, actor=actor, order=order)
    order.stock_held = False
    order.save(update_fields=["stock_held", "updated_at"])


def cancel_order(orders, order_id, actor, reason):
    """Cancel an order that has not been shipped. Used by the customer and by the administrator.

    `orders` is the set of orders this person may cancel.
    """
    with transaction.atomic():
        order = get_object_or_404(orders.select_for_update(of=("self",)), id=order_id)
        if order.status == Order.Status.CANCELLED:
            return order  # A repeated click. It is already done.
        was_paid = order.status == Order.Status.PAID
        if order.status not in (
            Order.Status.PENDING_PAYMENT,
            Order.Status.PAYMENT_FAILED,
            Order.Status.PAID,
        ):
            raise ApiError(
                409, f"This order is {order.get_status_display().lower()}, so it cannot be cancelled."
            )

        # 1. Cancel it and give the stock back.
        order.status = Order.Status.CANCELLED
        order.cancelled_at = timezone.now()
        order.cancelled_by = actor
        order.cancel_reason = reason
        order.save()
        release_stock(order, f"{order.number} cancelled", actor=actor)

        # 2. Paid: send the money back. Not paid: close the payment. If money still
        #    arrives for it later, apply_payment_result() refunds it.
        payments = Payment.objects.select_for_update().filter(order=order)
        if was_paid:
            for payment in payments.filter(status=Payment.Status.CAPTURED):
                payment.status = Payment.Status.REFUND_PENDING
                payment.save(update_fields=["status", "updated_at"])
                transaction.on_commit(lambda pk=payment.id: refund_payment.delay(pk), robust=True)
        else:
            payments.filter(status__in=Payment.OPEN).update(
                status=Payment.Status.FAILED, error_description="The order was cancelled."
            )

        # 3. Tell both sides.
        context = {"order": order, "refund": was_paid}
        queue_email("order_cancelled", context, to=order.customer.email, order=order)
        queue_email("admin_order_cancelled", context, order=order)
    return order
