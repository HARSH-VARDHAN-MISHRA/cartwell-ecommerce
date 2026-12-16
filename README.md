# Thela: e-commerce and inventory management

A shop where the stock is never sold twice, a double click never makes two orders, and a payment is only
trusted after the server has checked it.

![The shop](docs/images/shop.webp)

| | |
|---|---|
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS, React Query |
| **Backend** | Python 3.13, Django 5.2, Django REST Framework |
| **Data** | PostgreSQL 17, Redis |
| **Background work** | Celery: two workers and one scheduler |
| **Payments** | Razorpay Test Mode: checkout, server-side verification, webhooks, refunds |
| **Docs** | Swagger at `/api/docs/`, [OpenAPI file](docs/openapi.yaml), [Postman collection](docs/postman_collection.json) |

More to read: [why it is built this way](docs/decisions.md) and a [10 minute demo](docs/demo.md).

## Start it

You need Docker. No `.env` file and no Razorpay account are needed for a first look.

```bash
docker compose up --build
```

| Open | What |
|---|---|
| http://localhost:8080 | The shop |
| http://localhost:8080/admin | The admin area |
| http://localhost:8080/api/docs/ | Swagger |
| http://localhost:8025 | Every email the app sends, with the sign-in codes |

The first start fills the shop with 16 products, some customers and two weeks of orders.

| Account | Email | Password |
|---|---|---|
| Admin | `admin@thela.example` | `thela-demo-2026` |
| Customer | `asha@example.com` | `thela-demo-2026` |

After the password you are asked for a 6 digit code. Read it at http://localhost:8025.

To see every step of a purchase checked automatically:

```bash
python scripts/smoke.py
```

### Use real Razorpay test keys

Without keys, a small window plays the part of Razorpay, so success, failure and pending can all be shown offline.
It runs the same code after that point, and it cannot be switched on when `DEBUG=false`.

1. `cp .env.example .env`
2. In the Razorpay dashboard, switch to **Test Mode**, make an API key, and put both parts in `.env`.
3. For webhooks, Razorpay must reach your computer: run `cloudflared tunnel --url http://localhost:8080`, then add
   `https://<your tunnel>/api/payments/webhook/` as a webhook with the events `payment.authorized`,
   `payment.captured` and `payment.failed`. Use the same secret in `RAZORPAY_WEBHOOK_SECRET`.
4. `docker compose up --build` again.

Webhooks can also be tested without a tunnel. This sends the same signed event three times. Use the number of an order
you placed, after pressing Pay:

```bash
docker compose exec backend python manage.py send_test_webhook --order TH-00032 --times 3
```

### Without Docker (Windows)

```powershell
powershell -ExecutionPolicy Bypass -File scripts\dev.ps1
```

Needs Node 22+ and Python 3.13. It downloads PostgreSQL and a mail catcher into `.local/`, uses a stand-in for Redis,
and opens the shop on http://localhost:5173 with emails on http://localhost:1080.

## What it does

**Accounts.** Register with an email code, sign in with password plus code, reset a password, sign out. Codes are hashed,
last 5 minutes, work once, allow 5 wrong tries and have limits per email and per address. Signing out, changing the
password or being switched off by an administrator ends the session at once.

**Roles.** Every endpoint names the role that may call it. A customer who asks for another customer's order gets a 404.

**Products.** Search, filters, sorting and pages in the shop and the admin area. Pictures, categories, hiding and
deleting. Every change goes to an audit log that the database itself refuses to edit or delete.

**Orders.** Stock is taken when the order is placed, kept for 15 minutes, and given back if the payment fails, the time
runs out or the order is cancelled.

**Payments.** The result can arrive from the browser, a webhook or a background check, in any order and more than once.
All three end in one function that counts each payment once.

**Emails.** 18 kinds, sent in the background, tried again on temporary errors, logged with their status.

**Admin area.** Dashboard with verified revenue, orders, payments, customers, stock, emails, webhooks and alerts.

![The dashboard](docs/images/dashboard.webp)

## How it fits together

```mermaid
flowchart LR
    browser[Browser] --> nginx[Nginx: React app, pictures]
    nginx --> api[Django API]
    razorpay[Razorpay] -- webhooks --> nginx
    api --> db[(PostgreSQL)]
    api --> redis[(Redis)]
    beat[Celery beat] --> redis
    redis --> wp[Payments worker]
    redis --> wd[Default worker]
    wp --> db
    wd --> db
    wp --> razorpay
    wd --> mail[Mail server]
```

```
backend/apps/
  accounts/    users, codes, sessions
  catalog/     products, categories, stock, audit log
  orders/      cart, checkout, order status
  payments/    Razorpay, webhooks, refunds
  emails/      messages, queue, delivery log
  dashboard/   the numbers on the first admin page
  core/        roles, errors, lists, alerts
frontend/src/
  features/    one folder per part of the site
  components/  buttons, inputs, dialogs
  lib/         API client, types, formatting
```

## Tests

```bash
docker compose up -d postgres
cd backend
pip install -r requirements-dev.txt
POSTGRES_PORT=5433 POSTGRES_PASSWORD=shop-local-only pytest
```

93 tests run on a real PostgreSQL, because row locks are what is being tested. The concurrency tests use real threads:
20 people buying the last 5 units, the same checkout sent 10 times, a browser and a webhook arriving together. I checked
that these tests fail when the matching lock is removed.

GitHub Actions runs the tests, the linters and the build, then starts the Docker setup and buys something in it.

## Settings

All of them are in [.env.example](.env.example) with an explanation. Before going live: `DEBUG=false`, a real
`SECRET_KEY`, your own passwords, https with `COOKIE_SECURE=true`, a real mail server, and live Razorpay keys.
`python manage.py create_admin` makes the first administrator.
