"""What delivery costs, and who may pay in cash. The checkout page and the checkout itself both ask here."""

from decimal import Decimal

from .models import CodSettings


def shipping_charge(method, subtotal):
    if method.free_above is not None and subtotal >= method.free_above:
        return Decimal(0)
    return method.charge


def cod_problem(rules: CodSettings, items, subtotal):
    """Why this cart cannot be paid in cash, in words for the customer. None means it can."""
    if not rules.is_enabled:
        return "Cash on delivery is not available right now."
    blocked = [item.product.name for item in items if not item.product.category.cod_allowed]
    if blocked:
        return f"Cash on delivery is not available for {', '.join(blocked)}."
    if subtotal < rules.min_amount:
        return f"Cash on delivery starts at Rs {rules.min_amount:,.0f} of products."
    if rules.max_amount is not None and subtotal > rules.max_amount:
        return f"Cash on delivery is available up to Rs {rules.max_amount:,.0f} of products."
    return None
