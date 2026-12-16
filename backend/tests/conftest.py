import re
import threading
import uuid
from types import SimpleNamespace

import pytest
from django.core import mail
from django.core.cache import cache
from django.db import connection
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken

from apps.accounts.models import User, UserSession
from apps.catalog.models import Category, Product
from apps.delivery.models import ShippingMethod
from apps.orders.models import Cart, CartItem

# transaction=True everywhere: on_commit() then really runs, and threads really see each other's rows.
pytestmark = pytest.mark.django_db(transaction=True)

ADDRESS = {
    "ship_name": "Asha Rao",
    "ship_phone": "9876543210",
    "ship_address": "12 MG Road",
    "ship_city": "Bengaluru",
    "ship_state": "Karnataka",
    "ship_pincode": "560001",
}


@pytest.fixture(autouse=True)
def clean(transactional_db):
    cache.clear()
    ShippingMethod.objects.all().delete()  # the first test still sees the ones a migration makes
    mail.outbox = []


def client_for(user):
    client = APIClient()
    if user:
        session = UserSession.objects.create(user=user, key=uuid.uuid4().hex)
        token = AccessToken()
        token["sid"] = session.key
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
    return client


def make_user(number=1, role="customer"):
    user = User(
        email=f"{role}{number}@example.com",
        full_name=f"{role.title()} {number}",
        mobile=f"9{number:09d}" if role == "customer" else f"8{number:09d}",
        role=role,
        is_active=True,
        email_verified_at=timezone.now(),
    )
    user.set_password("correct-horse-9")
    user.save()
    return user


def make_product(sku="MUG-1", stock=5, price="100.00", **extra):
    category, _ = Category.objects.get_or_create(name="Kitchen", slug="kitchen")
    extra = {"name": f"Product {sku}", "category": category, "low_stock_at": 0, **extra}
    return Product.objects.create(sku=sku, stock=stock, price=price, **extra)


def fill_cart(user, *lines):
    cart, _ = Cart.objects.get_or_create(customer=user)
    for product, quantity in lines:
        CartItem.objects.create(cart=cart, product=product, quantity=quantity)


def free_shipping():
    return ShippingMethod.objects.get_or_create(name="Free", defaults={"estimate": "3 days"})[0]


def checkout(client, total, key=None, **extra):
    return client.post(
        "/api/orders/",
        {**ADDRESS, "expected_total": total, "shipping_method": free_shipping().id, **extra},
        format="json",
        headers={"Idempotency-Key": str(key or uuid.uuid4())},
    )


def last_code(to=None):
    """Read the newest one-time code from the mailbox, like a person would."""
    for message in reversed(mail.outbox):
        found = re.search(r"Code: (\d{6})", message.body)
        if found and (to is None or message.to == [to]):
            return found[1]
    raise AssertionError("No code was sent")


def run_together(*jobs):
    """Run every job in its own thread, all released at the same moment."""
    barrier = threading.Barrier(len(jobs))
    results = [None] * len(jobs)

    def work(index, job):
        try:
            connection.ensure_connection()  # connect first, so that the race is about the job itself
            barrier.wait()
            results[index] = job()
        except Exception as error:
            results[index] = error
        finally:
            connection.close()

    threads = [threading.Thread(target=work, args=item) for item in enumerate(jobs)]
    [thread.start() for thread in threads]
    [thread.join(60) for thread in threads]
    errors = [result for result in results if isinstance(result, Exception)]
    assert not errors, errors
    return results


@pytest.fixture
def admin():
    user = make_user(role="admin")
    return SimpleNamespace(user=user, api=client_for(user))


@pytest.fixture
def customer():
    user = make_user()
    return SimpleNamespace(user=user, api=client_for(user))
