"""The words of every email. Each one is: subject, heading, body (Django template syntax)."""

ITEMS = (
    "{% for item in order.items.all %}{{ item.quantity }} x {{ item.name }} ({{ item.sku }}), "
    "Rs {{ item.line_total }}\n{% endfor %}Delivery: Rs {{ order.shipping_charge }}\n"
    "{% if order.is_cod %}Cash on delivery fee: Rs {{ order.cod_fee }}\n{% endif %}"
    "Total: Rs {{ order.total }}"
)

MESSAGES = {
    # --- To the customer
    "register_otp": (
        "Your Cartwell verification code",
        "Confirm your email",
        "Hi {{ name }},\n\nEnter this code to activate your account. "
        "It works once, for {{ minutes }} minutes.",
    ),
    "login_otp": (
        "Your Cartwell sign-in code",
        "Finish signing in",
        "Hi {{ name }},\n\nEnter this code to sign in. It works once, for {{ minutes }} minutes.\n\n"
        "If this was not you, change your password: someone knows it.",
    ),
    "reset_otp": (
        "Your Cartwell password reset code",
        "Reset your password",
        "Hi {{ name }},\n\nEnter this code to choose a new password. "
        "It works once, for {{ minutes }} minutes.\n\n"
        "If you did not ask for this, you can ignore this email.",
    ),
    "welcome": (
        "Welcome to Cartwell",
        "Your account is ready",
        "Hi {{ name }},\n\nYour email is confirmed and your account is active. You can now sign in and shop.",
    ),
    "order_confirmation": (
        "We have your order {{ order.number }}",
        "Order {{ order.number }} is placed",
        "Hi {{ order.ship_name }},\n\n"
        "{% if order.is_cod %}We will pack it now. Please keep Rs {{ order.total }} ready for the courier."
        "{% else %}We are holding these items for you until the payment is complete.{% endif %}\n\n" + ITEMS,
    ),
    "payment_success": (
        "Payment received for {{ order.number }}",
        "Payment received",
        "Hi {{ order.ship_name }},\n\nWe received Rs {{ order.total }} for order {{ order.number }}. "
        "We will pack it now.",
    ),
    "payment_failed": (
        "Payment failed for {{ order.number }}",
        "Your payment did not go through",
        "Hi {{ order.ship_name }},\n\nThe payment for order {{ order.number }} failed: {{ reason }}\n\n"
        "You can try again from the order page. If money left your account, your bank returns it.",
    ),
    "order_shipped": (
        "Order {{ order.number }} is on its way",
        "Your order is on its way",
        "Hi {{ order.ship_name }},\n\nWe sent order {{ order.number }} today."
        "{% if order.shipping_estimate %} It usually takes {{ order.shipping_estimate }}.{% endif %}"
        "{% if order.tracking_number %}\n\n{{ order.courier|default:'Courier' }}, "
        "tracking number {{ order.tracking_number }}{% endif %}"
        "{% if order.is_cod %}\n\nPlease keep Rs {{ order.total }} ready for the courier.{% endif %}",
    ),
    "order_cancelled": (
        "Order {{ order.number }} is cancelled",
        "Your order is cancelled",
        "Hi {{ order.ship_name }},\n\nOrder {{ order.number }} is cancelled. "
        "Reason: {{ order.cancel_reason }}"
        "{% if refund %}\n\nYour refund of Rs {{ order.total }} has started.{% endif %}",
    ),
    "refund_started": (
        "We are refunding a payment for {{ order.number }}",
        "Your refund has started",
        "Hi {{ order.ship_name }},\n\nA payment of Rs {{ amount }} for order {{ order.number }} "
        "arrived when we could no longer use it, so we are sending it back.",
    ),
    # --- To the administrator
    "admin_new_customer": (
        "New customer: {{ name }}",
        "A new customer registered",
        "Name: {{ name }}\nEmail: {{ email }}\nMobile: {{ mobile }}",
    ),
    "admin_product_created": (
        "Product created: {{ product.sku }}",
        "Product created",
        "{{ product.name }} ({{ product.sku }})\nPrice: Rs {{ product.price }}\n"
        "Stock: {{ product.stock }}\nBy: {{ actor }}",
    ),
    "admin_product_updated": (
        "Product updated: {{ product.sku }}",
        "Product updated",
        "{{ product.name }} ({{ product.sku }})\n{% for field, values in changes.items %}"
        "{{ field }}: {{ values.old }} → {{ values.new }}\n{% endfor %}By: {{ actor }}",
    ),
    "admin_product_deleted": (
        "Product deleted: {{ product.sku }}",
        "Product deleted",
        "{{ product.name }} ({{ product.sku }})\nBy: {{ actor }}",
    ),
    "admin_stock_changed": (
        "Stock changed: {{ product.sku }}",
        "Stock changed by hand",
        "{{ product.name }} ({{ product.sku }})\nChange: {{ change }}\nStock now: {{ product.stock }}\n"
        "Reason: {{ reason }}\nBy: {{ actor }}",
    ),
    "admin_low_stock": (
        "Low stock: {{ product.sku }} has {{ product.stock }} left",
        "A product is running low",
        "{{ product.name }} ({{ product.sku }})\nLeft: {{ product.stock }}\n"
        "Warning level: {{ product.low_stock_at }}",
    ),
    "admin_new_order": (
        "New order {{ order.number }}: Rs {{ order.total }}",
        "New order {{ order.number }}",
        "Customer: {{ order.customer.email }}\nPayment: {{ order.get_payment_method_display }}\n"
        "These items left the available stock:\n\n" + ITEMS,
    ),
    "admin_payment_update": (
        "Payment {{ status }}: {{ order.number }}",
        "Payment {{ status }}",
        "Order: {{ order.number }}\nAmount: Rs {{ amount }}\nCustomer: {{ order.customer.email }}"
        "{% if reason %}\nDetails: {{ reason }}{% endif %}",
    ),
    "admin_order_cancelled": (
        "Order cancelled: {{ order.number }}",
        "Order {{ order.number }} cancelled",
        "Customer: {{ order.customer.email }}\nReason: {{ order.cancel_reason }}\n"
        "Stock given back:\n\n" + ITEMS,
    ),
}
