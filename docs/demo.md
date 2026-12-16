# Demo, about 10 minutes

Start with `docker compose up --build` and open two browser windows: one normal for the customer, one private for the
admin. Keep http://localhost:8025 (emails) open in a tab. To show expiry quickly, put `ORDER_HOLD_MINUTES=1` in `.env`
first. A sign-in code can be asked for five times an hour, so sign in once before you start.

| # | Do this | What to point out |
|---|---|---|
| 1 | Register a new customer. Read the code in Mailpit. Use it. | No account works before the code. The welcome email and the admin's email arrive by themselves. |
| 2 | Sign in as `asha@example.com`, type a wrong code once. | Five wrong tries end the code. A new one can be asked for after 60 seconds. |
| 3 | Search "mug", filter by price, sort, open a product. | The filters are in the address: reload the page and they stay. |
| 4 | Add 2 to the cart, check out. | The order keeps the stock for 15 minutes, with a countdown. |
| 5 | Choose **Payment fails**. | The stock went back. See the audit log: -2, then +2 by "system". |
| 6 | **Pay again**, choose **Stays pending**. | The page confirms by itself after about 20 seconds. The browser is not needed for that: a webhook or a worker does it too. |
| 7 | As admin, open the order and mark it as shipped. | A shipped order cannot be cancelled any more. |
| 8 | Place another order, pay it, cancel it. | The stock returns and the refund runs in the background. |
| 9 | Run the webhook command below. | Three deliveries, one event, nothing paid twice. Then a wrong signature: 400. |
| 10 | As admin, take stock below the limit for a product. | A low stock alert and email. Add stock: the alert closes itself. |
| 11 | Change a price, open the audit log. | Old and new value, who and when. The database refuses to edit the log. |
| 12 | `docker compose stop mailpit`, place an order, look at Emails in the admin area, then `docker compose start mailpit`. | The order worked. The email is tried again and goes out. |
| 13 | Dashboard, then `/api/docs/`. | Revenue counts only verified payments that were not refunded. |

```bash
docker compose exec backend python manage.py send_test_webhook --order CW-00032 --times 3
docker compose exec backend python manage.py send_test_webhook --order CW-00032 --bad-signature
```

**Twenty people and five items.** This cannot be shown by hand, so show the test, then run it:

```bash
cd backend && pytest -v tests/test_concurrency.py
```

**All of it in 20 seconds:** `python scripts/smoke.py`
