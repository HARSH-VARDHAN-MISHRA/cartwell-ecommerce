import uuid

from django.core import mail

from apps.catalog.models import AuditLog, Product
from apps.orders.models import CartItem, Order

from .conftest import checkout, client_for, fill_cart, make_product, make_user


def test_cart(customer):
    product = make_product(stock=3)
    url = f"/api/cart/items/{product.id}/"
    customer.api.put(url, {"quantity": 2})
    cart = customer.api.put(url, {"quantity": 2}).json()  # repeated: still 2
    assert (cart["count"], cart["total"]) == (2, "200.00")
    answer = customer.api.put(url, {"quantity": 4})
    assert answer.status_code == 409 and answer.json()["message"] == "Only 3 left of Product MUG-1."
    Product.objects.update(stock=1)
    assert customer.api.get("/api/cart/").json()["items"][0]["problem"] == "Only 1 left."
    assert customer.api.delete(url).json()["count"] == 0


def test_checkout(customer, admin):
    product = make_product(stock=5)
    fill_cart(customer.user, (product, 2))
    answer = checkout(customer.api, "200.00")
    order = answer.json()
    assert answer.status_code == 201 and order["status"] == "pending_payment"
    product.refresh_from_db()
    assert product.stock == 3
    assert CartItem.objects.count() == 0
    log = AuditLog.objects.get()
    assert (log.order_id, log.actor, log.reason) == (order["id"], customer.user, f"Sold in {order['number']}")
    assert {message.to[0] for message in mail.outbox} == {customer.user.email, "admin@cartwell.example"}

    # Later edits to the product do not change the order.
    admin.api.patch(f"/api/admin/products/{product.id}/", {"name": "New name", "price": "999"})
    item = customer.api.get(f"/api/orders/{order['id']}/").json()["items"][0]
    assert (item["name"], item["price"]) == ("Product MUG-1", "100.00")


def test_checkout_refuses_a_price_the_customer_did_not_see(customer):
    product = make_product(stock=5)
    fill_cart(customer.user, (product, 1))
    Product.objects.update(price="120.00")
    answer = checkout(customer.api, "100.00")
    assert answer.status_code == 409 and answer.json()["total"] == "120.00"
    assert Order.objects.count() == 0


def test_not_enough_stock_saves_nothing(customer):
    a, b = make_product("A", stock=5), make_product("B", stock=1)
    fill_cart(customer.user, (a, 2), (b, 2))
    answer = checkout(customer.api, "400.00")
    assert answer.status_code == 409 and answer.json()["product"] == b.id
    a.refresh_from_db()
    assert a.stock == 5
    assert (Order.objects.count(), AuditLog.objects.count(), len(mail.outbox)) == (0, 0, 0)
    assert CartItem.objects.count() == 2


def test_checkout_checks_its_input(customer):
    assert checkout(customer.api, "0").json()["message"] == "Your cart is empty."
    fill_cart(customer.user, (make_product(), 1))
    errors = checkout(customer.api, "100", ship_phone="123", ship_pincode="12").json()["errors"]
    assert set(errors) == {"ship_phone", "ship_pincode"}
    no_key = customer.api.post("/api/orders/", {})
    assert no_key.status_code == 400 and "Idempotency-Key" in no_key.json()["message"]
    Product.objects.update(is_active=False)
    assert "no longer sold" in checkout(customer.api, "100").json()["message"]


def test_repeated_key_returns_the_same_order(customer):
    product = make_product(stock=5)
    key = uuid.uuid4()
    fill_cart(customer.user, (product, 1))
    first = checkout(customer.api, "100", key)
    fill_cart(customer.user, (product, 1))
    second = checkout(customer.api, "100", key)
    assert (first.status_code, second.status_code) == (201, 200)
    assert first.json()["id"] == second.json()["id"]


def test_other_peoples_orders_do_not_exist(customer):
    fill_cart(customer.user, (make_product(), 1))
    order = checkout(customer.api, "100").json()
    stranger = client_for(make_user(2))
    assert stranger.get(f"/api/orders/{order['id']}/").status_code == 404
    assert stranger.get("/api/orders/").json()["count"] == 0


def test_admin_order_steps(customer, admin):
    fill_cart(customer.user, (make_product(), 1))
    order = checkout(customer.api, "100").json()
    url = f"/api/admin/orders/{order['id']}"
    assert admin.api.post(f"{url}/ship/").status_code == 409  # not paid
    Order.objects.update(status="paid")
    assert admin.api.post(f"{url}/deliver/").status_code == 409  # not shipped
    assert admin.api.post(f"{url}/ship/").json()["status"] == "shipped"
    assert customer.api.post(f"/api/orders/{order['id']}/cancel/").status_code == 409
    assert admin.api.post(f"{url}/deliver/").json()["status"] == "delivered"
    assert admin.api.get("/api/admin/orders/", {"search": order["number"]}).json()["count"] == 1
    assert admin.api.get("/api/admin/orders/", {"status": "paid"}).json()["count"] == 0
    both = admin.api.get("/api/admin/orders/", {"status": ["paid", "delivered"]}).json()
    assert both["count"] == 1


def test_admin_cancel(customer, admin):
    product = make_product(stock=5)
    fill_cart(customer.user, (product, 2))
    order = checkout(customer.api, "200").json()
    body = {"reason": "Damaged in store"}
    answer = admin.api.post(f"/api/admin/orders/{order['id']}/cancel/", body).json()
    assert (answer["status"], answer["cancel_reason"]) == ("cancelled", "Damaged in store")
    product.refresh_from_db()
    assert product.stock == 5
