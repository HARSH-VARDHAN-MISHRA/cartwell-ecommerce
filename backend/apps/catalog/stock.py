from django.utils import timezone

from apps.core.errors import ApiError
from apps.core.models import Alert
from apps.emails.queue import queue_email

from .models import AuditLog, Product


class OutOfStock(ApiError):
    def __init__(self, product):
        left = f"Only {product.stock} left" if product.stock else "Nothing left"
        super().__init__(409, f"{left} of {product.name}.", product=product.id, available=product.stock)


def change_stock(changes, reason, actor=None, order=None):
    """Add or take stock: changes = {product_id: +5 or -2}. Must run inside a transaction.

    All or nothing. This is the only code that writes `stock`, so every change is
    checked, locked and logged the same way.
    """
    # 1. Lock the rows, always in id order. Two orders with the same products in a
    #    different order then wait for each other instead of blocking each other forever.
    products = list(Product.objects.select_for_update().filter(id__in=changes).order_by("id"))

    # 2. Check everything before changing anything.
    for product in products:
        if product.stock + changes[product.id] < 0:
            raise OutOfStock(product)

    for product in products:
        before = product.stock
        product.stock += changes[product.id]
        product.save(update_fields=["stock", "updated_at"])

        # 3. Write the audit log.
        AuditLog.objects.create(
            product=product,
            sku=product.sku,
            product_name=product.name,
            action=AuditLog.Action.STOCK,
            changes={"stock": {"old": before, "new": product.stock}},
            stock_before=before,
            stock_after=product.stock,
            reason=reason,
            order=order,
            actor=actor,
            actor_email=actor.email if actor else "system",
        )

        # 4. Warn only when the stock crosses its level, not on every sale below it.
        if before > product.low_stock_at >= product.stock:
            message = f"{product.name} ({product.sku}) has {product.stock} left."
            Alert.open_once(Alert.Kind.LOW_STOCK, message, product=product)
            queue_email("admin_low_stock", {"product": product})
        elif product.stock > product.low_stock_at:
            Alert.objects.filter(kind=Alert.Kind.LOW_STOCK, product=product, resolved_at=None).update(
                resolved_at=timezone.now()
            )
    return products
