import io

import pytest
from django.core import mail
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import Error, connection
from PIL import Image

from apps.catalog.models import AuditLog, Category, Product
from apps.core.models import Alert

from .conftest import client_for, make_product


def skus(api, url="/api/admin/products/", **params):
    answer = api.get(url, params)
    assert answer.status_code == 200, answer.json()
    return [row["sku"] for row in answer.json()["results"]]


def picture(kind="PNG", name="photo.png"):
    data = io.BytesIO()
    Image.new("RGB", (20, 20), "blue").save(data, kind)
    return SimpleUploadedFile(name, data.getvalue())


def new_product(api, **changes):
    category, _ = Category.objects.get_or_create(name="Desk", slug="desk")
    body = {"name": "Lamp", "sku": "lamp-1", "category": category.id, "price": "499.50", "stock": 8}
    return api.post("/api/admin/products/", {**body, **changes}, format="json")


def test_create_edit_delete_are_logged_with_the_actor(admin):
    product_id = new_product(admin.api).json()["id"]
    url = f"/api/admin/products/{product_id}/"
    assert admin.api.patch(url, {"price": "450.00", "name": "Lamp"}).json()["price"] == "450.00"
    assert admin.api.patch(url, {"name": "Lamp"}).status_code == 200  # nothing changed: no log
    assert admin.api.delete(url).status_code == 204

    logs = list(AuditLog.objects.order_by("id"))
    assert [log.action for log in logs] == ["created", "stock", "updated", "deleted"]
    assert logs[2].changes == {"price": {"old": "499.50", "new": "450.00"}}
    assert (logs[1].stock_before, logs[1].stock_after) == (0, 8)
    assert {log.actor_email for log in logs} == {admin.user.email}
    assert [message.subject.split(":")[0] for message in mail.outbox] == [
        "Product created",
        "Product updated",
        "Product deleted",
    ]
    # The delete is soft: the row stays for old orders, and its SKU stays taken.
    assert Product.objects.get().deleted_at
    assert "sku" in new_product(admin.api).json()["errors"]
    assert skus(admin.api) == []


@pytest.mark.parametrize("sql", ["UPDATE catalog_auditlog SET reason = 'x'", "DELETE FROM catalog_auditlog"])
def test_the_database_refuses_to_change_the_log(admin, sql):
    new_product(admin.api)
    with pytest.raises(Error, match="audit log cannot be changed"), connection.cursor() as cursor:
        cursor.execute(sql)


def test_stock_cannot_go_below_zero_even_with_sql():
    make_product(stock=1)
    with pytest.raises(Error, match="product_stock_not_negative"):
        Product.objects.update(stock=-1)


def test_stock_change(admin):
    product = make_product(stock=10, low_stock_at=5)
    url = f"/api/admin/products/{product.id}/stock/"
    assert admin.api.post(url, {"change": -11, "reason": "Broken"}).status_code == 409
    assert admin.api.post(url, {"change": 0, "reason": "Nothing"}).status_code == 400
    assert admin.api.post(url, {"change": -3, "reason": "Broken"}).json()["stock"] == 7
    assert admin.api.patch(f"/api/admin/products/{product.id}/", {"stock": 99}).status_code == 400
    log = AuditLog.objects.get()
    assert (log.reason, log.stock_before, log.stock_after) == ("Broken", 10, 7)


def test_deleting_a_product_closes_its_alert(admin):
    product = make_product(stock=7, low_stock_at=5)
    admin.api.post(f"/api/admin/products/{product.id}/stock/", {"change": -3, "reason": "Broken"})
    assert Alert.objects.get().resolved_at is None
    admin.api.delete(f"/api/admin/products/{product.id}/")
    assert Alert.objects.get().resolved_at


def test_low_stock_warns_once_when_crossed_and_closes_itself(admin):
    product = make_product(stock=7, low_stock_at=5)
    url = f"/api/admin/products/{product.id}/stock/"
    for _ in range(4):  # 6, 5 (crossed), 4, 3
        admin.api.post(url, {"change": -1, "reason": "Sale"})
    assert len([message for message in mail.outbox if message.subject.startswith("Low stock")]) == 1
    assert Alert.objects.filter(resolved_at=None).count() == 1
    admin.api.post(url, {"change": 20, "reason": "Delivery"})
    assert Alert.objects.filter(resolved_at=None).count() == 0


def test_shop_shows_only_what_is_on_sale():
    make_product("SHOWN")
    hidden = make_product("OFF", is_active=False)
    visitor = client_for(None)
    assert skus(visitor, "/api/products/") == ["SHOWN"]
    assert visitor.get(f"/api/products/{hidden.id}/").status_code == 404
    Category.objects.update(is_active=False)
    assert skus(visitor, "/api/products/") == []


def test_search(admin):
    make_product("AB-100", name="Blue Mug", description="Holds tea")
    make_product("AB-1000", name="Red Mug")
    make_product("CD-200", name="Tea Towel")
    # Every word must match, but in any field.
    assert skus(admin.api, search="mug tea") == ["AB-100"]
    assert skus(admin.api, search="kitchen towel") == ["CD-200"]
    # Dashes do not matter, and the exact SKU comes first.
    assert skus(admin.api, search="ab100", sort="name") == ["AB-100", "AB-1000"]
    assert skus(admin.api, search="AB-1000") == ["AB-1000"]
    assert skus(admin.api, search="ab-100", sort="-name") == ["AB-100", "AB-1000"]
    assert skus(admin.api, search="100%") == []


def test_filters_combine(admin):
    desk = Category.objects.create(name="Desk", slug="desk")
    make_product("A", stock=0, price="50")
    make_product("B", stock=3, price="150", low_stock_at=5)
    make_product("C", stock=50, price="250", category=desk)
    make_product("D", stock=50, price="350", is_active=False)
    api = admin.api
    assert skus(api, sort="name") == ["A", "B", "C", "D"]
    assert skus(api, price_min=100, price_max=300, sort="price") == ["B", "C"]
    assert skus(api, out_of_stock=True) == ["A"]
    assert skus(api, low_stock=True, sort="name") == ["A", "B"]
    assert skus(api, is_active=False) == ["D"]
    assert skus(api, sku=["A", "c"], sort="name") == ["A", "C"]
    assert skus(api, category=desk.id) == ["C"]
    assert skus(api, stock_min=1, stock_max=10) == ["B"]
    assert skus(api, has_image=True) == []
    assert skus(api, sort="-price", in_stock=True) == ["D", "C", "B"]


def test_wrong_filters_name_the_parameter(admin):
    for name, value in {"page": 0, "price_min": "x", "sort": "password", "is_active": "maybe"}.items():
        answer = admin.api.get("/api/admin/products/", {name: value})
        assert answer.status_code == 400 and name in answer.json()["errors"]


def test_pages_do_not_repeat_rows(admin):
    for number in range(25):
        make_product(f"P{number}", price="10")
    seen = []
    for page in (1, 2, 3):
        seen += skus(admin.api, page=page, page_size=10, sort="price")
    assert len(seen) == len(set(seen)) == 25


def test_images(admin, settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    product = make_product()
    url = f"/api/admin/products/{product.id}/images/"
    answer = admin.api.post(url, {"image": picture()}, format="multipart")
    assert answer.status_code == 201
    image = answer.json()["images"][0]
    assert image["url"].endswith(".png") and "photo" not in image["url"]

    fake = SimpleUploadedFile("photo.png", b"<script>alert(1)</script>")
    assert admin.api.post(url, {"image": fake}, format="multipart").status_code == 400
    assert admin.api.post(url, {"image": picture("GIF")}, format="multipart").status_code == 400
    assert admin.api.delete(f"{url}{image['id']}/").status_code == 204
    assert not list(tmp_path.rglob("*.png"))
    assert AuditLog.objects.count() == 2


def test_category_with_products_cannot_be_deleted(admin):
    product = make_product()
    assert admin.api.delete(f"/api/admin/categories/{product.category_id}/").status_code == 409
    empty = admin.api.post("/api/admin/categories/", {"name": "Garden"}).json()
    assert admin.api.delete(f"/api/admin/categories/{empty['id']}/").status_code == 204


def test_product_list_does_not_query_for_every_row(admin, django_assert_max_num_queries):
    for number in range(20):
        make_product(f"P{number}")
    with django_assert_max_num_queries(4):
        admin.api.get("/api/admin/products/")
