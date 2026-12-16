from decimal import Decimal

import pytest
import requests
from django.core import mail
from django.db import IntegrityError

from apps.catalog.models import Category
from apps.delivery import pincode
from apps.delivery.models import CodSettings, ShippingMethod
from apps.orders.models import Order
from apps.payments.models import Payment
from apps.payments.tasks import expire_orders

from .conftest import checkout, fill_cart, make_product, run_together


def options(person):
    return person.api.get("/api/checkout/options/").json()


def standard():
    return ShippingMethod.objects.create(name="Standard", estimate="3 to 6 days", charge=49, free_above=499)


def cash_order(customer, stock=5, quantity=2):
    """Two products of Rs 100, free delivery and the Rs 40 fee."""
    product = make_product(stock=stock)
    fill_cart(customer.user, (product, quantity))
    return product, checkout(customer.api, quantity * 100 + 40, payment_method="cod")


# --- Delivery


def test_delivery_is_charged_until_the_free_limit(customer):
    method = standard()
    fill_cart(customer.user, (make_product(stock=9), 4))
    choice = options(customer)["shipping"][0]
    assert (choice["charge"], choice["free_above"]) == ("49.00", "499.00")
    without = checkout(customer.api, "400", shipping_method=method.id)
    assert without.status_code == 409 and without.json()["total"] == "449.00"
    order = checkout(customer.api, "449", shipping_method=method.id).json()
    assert (order["subtotal"], order["shipping_charge"], order["total"]) == ("400.00", "49.00", "449.00")

    fill_cart(customer.user, (make_product("B", stock=9), 5))
    assert options(customer)["shipping"][0]["charge"] == "0.00"
    assert checkout(customer.api, "500", shipping_method=method.id).status_code == 201


def test_a_hidden_delivery_option_cannot_be_used(customer):
    method = standard()
    ShippingMethod.objects.update(is_active=False)
    fill_cart(customer.user, (make_product(), 1))
    assert options(customer)["shipping"] == []
    assert checkout(customer.api, "149", shipping_method=method.id).status_code == 409
    assert Order.objects.count() == 0


def test_old_orders_keep_their_delivery(customer, admin):
    method = standard()
    fill_cart(customer.user, (make_product(), 1))
    order = checkout(customer.api, "149", shipping_method=method.id).json()
    url = f"/api/admin/shipping-methods/{method.id}/"
    assert admin.api.patch(url, {"name": "Slow", "charge": "10"}).json()["charge"] == "10.00"
    assert admin.api.delete(url).status_code == 204
    order = customer.api.get(f"/api/orders/{order['id']}/").json()
    assert (order["shipping_name"], order["shipping_charge"]) == ("Standard", "49.00")


def test_the_database_refuses_a_total_that_does_not_add_up(customer):
    fill_cart(customer.user, (make_product(), 1))
    checkout(customer.api, "100")
    with pytest.raises(IntegrityError):
        Order.objects.update(total=1)


# --- Cash on delivery


@pytest.mark.parametrize(
    "rules, message",
    [
        ({"is_enabled": False}, "Cash on delivery is not available right now."),
        ({"min_amount": 300}, "Cash on delivery starts at Rs 300 of products."),
        ({"max_amount": 150}, "Cash on delivery is available up to Rs 150 of products."),
    ],
)
def test_cash_rules(customer, rules, message):
    CodSettings.load()
    CodSettings.objects.update(**rules)
    _, answer = cash_order(customer)
    assert answer.status_code == 409 and answer.json()["message"] == message
    assert options(customer)["cod"] == {"available": False, "problem": message, "fee": "40.00"}
    assert Order.objects.count() == 0


def test_cash_is_refused_for_a_category(customer, admin):
    product = make_product()
    other = Category.objects.create(name="Desk", slug="desk")
    lamp = make_product("LAMP", category=other)
    answer = admin.api.patch(f"/api/admin/categories/{other.id}/", {"cod_allowed": False})
    assert answer.json()["cod_allowed"] is False
    fill_cart(customer.user, (product, 1))
    assert options(customer)["cod"]["available"] is True
    fill_cart(customer.user, (lamp, 1))  # one such product is enough
    assert options(customer)["cod"]["problem"] == "Cash on delivery is not available for Product LAMP."
    assert checkout(customer.api, "240", payment_method="cod").status_code == 409
    assert checkout(customer.api, "200").status_code == 201  # online still works


def test_cash_order_from_start_to_end(customer, admin):
    product, answer = cash_order(customer)
    order = answer.json()
    assert answer.status_code == 201
    assert (order["status"], order["expires_at"], order["total"]) == ("confirmed", None, "240.00")
    product.refresh_from_db()
    assert product.stock == 3
    assert "Please keep Rs 240.00 ready" in mail.outbox[0].body + mail.outbox[1].body
    assert customer.api.post(f"/api/orders/{order['id']}/pay/").status_code == 409
    expire_orders()  # a cash order has no time limit
    assert Order.objects.get().status == "confirmed"

    url = f"/api/admin/orders/{order['id']}"
    sent = admin.api.post(f"{url}/ship/", {"courier": "Delhivery", "tracking_number": "DL123"}).json()
    assert (sent["status"], sent["tracking_number"]) == ("shipped", "DL123")
    assert "DL123" in mail.outbox[-1].body
    assert admin.api.get("/api/admin/dashboard/").json()["revenue"] == "0.00"  # no money yet
    # Two clicks on "Delivered" record the cash once.
    run_together(*[lambda: admin.api.post(f"{url}/deliver/").status_code] * 2)
    payment = Payment.objects.get()
    assert (payment.method, payment.status, payment.amount) == ("cod", "captured", Decimal(240))
    assert admin.api.get("/api/admin/dashboard/").json()["revenue"] == "240.00"
    assert admin.api.get("/api/admin/orders/", {"payment_method": "online"}).json()["count"] == 0


def test_customer_cancels_a_cash_order(customer):
    product, answer = cash_order(customer)
    order = customer.api.post(f"/api/orders/{answer.json()['id']}/cancel/").json()
    product.refresh_from_db()
    assert (order["status"], product.stock, Payment.objects.count()) == ("cancelled", 5, 0)


def test_parcel_refused_at_the_door(customer, admin):
    product, answer = cash_order(customer)
    number = answer.json()["id"]
    admin.api.post(f"/api/admin/orders/{number}/ship/")
    assert customer.api.post(f"/api/orders/{number}/cancel/").status_code == 409
    assert admin.api.post(f"/api/admin/orders/{number}/cancel/").json()["status"] == "cancelled"
    product.refresh_from_db()
    assert product.stock == 5


def test_rules_are_checked(customer, admin):
    url = "/api/admin/cod-settings/"
    assert customer.api.get(url).status_code == 403
    assert admin.api.patch(url, {"min_amount": "900", "max_amount": "100"}).status_code == 400
    assert admin.api.patch(url, {"fee": "-1"}).status_code == 400
    saved = admin.api.patch(url, {"max_amount": None, "fee": "25"}, format="json").json()
    assert (saved["max_amount"], saved["fee"]) == (None, "25.00")
    assert (
        admin.api.post(
            "/api/admin/shipping-methods/", {"name": "A", "estimate": "1 day", "charge": "-5"}
        ).status_code
        == 400
    )


# --- PIN codes


class Answer:
    def __init__(self, data):
        self.data = data

    def raise_for_status(self):
        pass

    def json(self):
        return self.data


POST, MAP = "postalpincode", "openstreetmap"


def test_pincode(customer, monkeypatch):
    calls, broken = [], set()

    def fake(url, **kwargs):
        calls.append(url)
        if any(name in url for name in broken):
            raise requests.ConnectionError
        if MAP in url:
            address = {"city": "Bhubaneswar Municipal Corporation", "state": "Odisha"}
            return Answer([{"address": address}])
        if "999999" in url:
            return Answer([{"Status": "Error", "PostOffice": None}])
        return Answer([{"Status": "Success", "PostOffice": [{"District": "Khordha", "State": "Orissa"}]}])

    monkeypatch.setattr(pincode.requests, "get", fake)
    for _ in range(2):
        assert customer.api.get("/api/pincode/751001/").json() == {"city": "Khordha", "state": "Odisha"}
    assert len(calls) == 1  # the second answer came from the cache
    assert customer.api.get("/api/pincode/999999/").status_code == 404
    assert customer.api.get("/api/pincode/12/").status_code == 400

    broken.add(POST)  # the second service takes over
    assert customer.api.get("/api/pincode/751002/").json()["city"] == "Bhubaneswar"
    broken.add(MAP)
    assert customer.api.get("/api/pincode/751003/").status_code == 503
    broken.clear()  # a failure is not remembered
    assert customer.api.get("/api/pincode/751003/").status_code == 200
