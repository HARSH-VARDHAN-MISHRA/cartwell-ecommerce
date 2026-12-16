"""Walks through the whole shop over HTTP, the way a customer does, and checks every step.

    python scripts/smoke.py                                     Docker (site on 8080, Mailpit on 8025)
    python scripts/smoke.py http://localhost:5173 http://localhost:1080    without Docker

It needs no packages. It works with the payment simulator, so leave the Razorpay keys empty.
"""

import json
import re
import secrets
import sys
import threading
import time
import urllib.error
import urllib.request
import uuid

SITE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8080"
MAIL = sys.argv[2] if len(sys.argv) > 2 else "http://localhost:8025"
ADDRESS = {
    "ship_name": "Smoke Test",
    "ship_phone": "9876543210",
    "ship_address": "1 Test Street, Andheri",
    "ship_city": "Mumbai",
    "ship_state": "Maharashtra",
    "ship_pincode": "400001",
}


def call(method, url, body=None, token=None, **headers):
    """Returns the status and the JSON answer."""
    request = urllib.request.Request(
        url, method=method, data=None if body is None else json.dumps(body).encode()
    )
    request.add_header("Content-Type", "application/json")
    if token:
        request.add_header("Authorization", f"Bearer {token}")
    for name, value in headers.items():
        request.add_header(name.replace("_", "-"), value)
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            status, text = response.status, response.read()
    except urllib.error.HTTPError as error:
        status, text = error.code, error.read()
    try:
        return status, json.loads(text)
    except ValueError:  # an empty answer, or a page
        return status, None


def check(name, ok, detail=""):
    print(("ok    " if ok else "FAIL  ") + name)
    if not ok:
        sys.exit(f"      {detail}")


def wait_for(read, seconds=30):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        if value := read():
            return value
        time.sleep(0.5)
    return None


def newest_code(email, subject):
    """The code in the newest matching email. Knows the API of Mailpit and of MailDev."""

    def read():
        status, data = call("GET", f"{MAIL}/api/v1/messages?limit=50")
        if status == 200:  # Mailpit, newest first
            for item in data["messages"]:
                if item["To"][0]["Address"] == email and subject in item["Subject"]:
                    text = call("GET", f"{MAIL}/api/v1/message/{item['ID']}")[1]["Text"]
                    return re.search(r"\b\d{6}\b", text).group()
        else:  # MailDev, oldest first
            for item in reversed(call("GET", f"{MAIL}/email")[1]):
                if item["to"][0]["address"] == email and subject in item["subject"]:
                    return re.search(r"\b\d{6}\b", item["text"]).group()

    return wait_for(read)


def main():
    api = f"{SITE}/api"
    check("the site answers", wait_for(lambda: call("GET", f"{api}/products/")[0] == 200, 60))

    # 1. Register. The account only works after the code from the email.
    email = f"smoke-{secrets.token_hex(4)}@example.com"
    password = f"Pw-{secrets.token_hex(8)}"
    mobile = f"9{secrets.randbelow(10**9):09}"
    person = {"full_name": "Smoke Test", "email": email, "mobile": mobile, "password": password}
    status, data = call("POST", f"{api}/auth/register/", person)
    check("registration sends a code", status in (200, 201), data)
    status, _ = call("POST", f"{api}/auth/login/", {"email": email, "password": password})
    check("no sign-in before the email is confirmed", status >= 400)
    code = newest_code(email, "")
    check("the code arrives by email", code)
    answer = {"challenge": data["challenge"], "code": code}
    status, data = call("POST", f"{api}/auth/register/verify/", answer)
    check("the code opens the account", status in (200, 201), data)
    token = data["access"]
    status, _ = call("POST", f"{api}/auth/register/verify/", answer)
    check("a used code does not work again", status >= 400)
    status, _ = call("GET", f"{api}/admin/dashboard/", token=token)
    check("a customer cannot open the admin API", status == 403, status)

    # 2. Fill the cart, and press "Place order" five times at once.
    product = next(p for p in call("GET", f"{api}/products/?in_stock=true")[1]["results"] if p["stock"] > 6)

    def stock():
        return call("GET", f"{api}/products/{product['id']}/")[1]["stock"]

    before = stock()
    status, data = call("PUT", f"{api}/cart/items/{product['id']}/", {"quantity": 2}, token)
    check("the product goes into the cart", status == 200, data)
    status, options = call("GET", f"{api}/checkout/options/", token=token)
    check("checkout offers a way to deliver", status == 200 and options["shipping"], options)
    method = options["shipping"][0]
    total = f"{float(options['subtotal']) + float(method['charge']):.2f}"
    order_form = {**ADDRESS, "shipping_method": method["id"], "expected_total": total}
    key, answers = str(uuid.uuid4()), []

    def place():
        answers.append(call("POST", f"{api}/orders/", order_form, token, Idempotency_Key=key))

    threads = [threading.Thread(target=place) for _ in range(5)]
    [thread.start() for thread in threads]
    [thread.join() for thread in threads]
    check("five clicks make one order", len({data.get("id") for _, data in answers}) == 1, answers)
    order = f"{api}/orders/{answers[0][1]['id']}"
    check("the stock is taken once", stock() == before - 2, stock())

    # 3. A failed payment gives the stock back. A second try takes it again.
    def pay(outcome):
        status, data = call("POST", f"{order}/pay/", {}, token)
        check("a payment starts", status == 200, data)
        form = {"razorpay_order_id": data["razorpay_order_id"], "outcome": outcome}
        return call("POST", f"{api}/payments/simulator/", form, token)[1]

    def read_order():
        return call("GET", f"{order}/", token=token)[1]

    pay("failed")
    call("POST", f"{order}/refresh-payment/", {}, token)  # the order page does this when the window closes
    check("the payment fails", read_order()["status"] == "payment_failed")
    check("the stock is back", stock() == before, stock())
    proof = pay("success")
    proof.pop("outcome", None)
    status, _ = call("POST", f"{order}/verify/", {**proof, "razorpay_signature": "0" * 64}, token)
    check("a forged payment is refused", status == 400, status)
    for name in ("the real payment is accepted", "sending it again changes nothing"):
        status, data = call("POST", f"{order}/verify/", proof, token)
        check(name, status == 200 and data["status"] == "paid", data)
    check("the stock is taken once again", stock() == before - 2, stock())

    # 4. Cancel. The money and the stock go back.
    status, data = call("POST", f"{order}/cancel/", {"reason": "Smoke test"}, token)
    check("the order is cancelled", status == 200 and data["status"] == "cancelled", data)
    check("the stock is back", stock() == before, stock())
    refunded = wait_for(lambda: any(p["status"] == "refunded" for p in read_order()["payments"]))
    check("a background worker refunds the payment", refunded)

    # 5. Cash on delivery: no payment window, confirmed at once.
    call("PUT", f"{api}/cart/items/{product['id']}/", {"quantity": 1}, token)
    options = call("GET", f"{api}/checkout/options/", token=token)[1]
    method, cod = options["shipping"][0], options["cod"]
    if cod["available"]:
        total = float(options["subtotal"]) + float(method["charge"]) + float(cod["fee"])
        cash = {"shipping_method": method["id"], "payment_method": "cod", "expected_total": f"{total:.2f}"}
        key = str(uuid.uuid4())
        status, data = call("POST", f"{api}/orders/", {**ADDRESS, **cash}, token, Idempotency_Key=key)
        check("a cash order is confirmed at once", status == 201 and data["status"] == "confirmed", data)
        status, data = call("POST", f"{api}/orders/{data['id']}/cancel/", {}, token)
        check("it can be cancelled, and the stock is back", status == 200 and stock() == before, data)
    print("\nEverything works.")


if __name__ == "__main__":
    main()
