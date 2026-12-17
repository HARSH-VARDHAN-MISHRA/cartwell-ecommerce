# Cartwell: e-commerce and inventory management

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

There are two ways. Both run the same code and fill the shop with 16 products, some customers and two weeks of orders.

| | Choose it when | You need |
|---|---|---|
| [With Docker](#with-docker) | You want everything with one command | [Docker Desktop](https://www.docker.com/products/docker-desktop/) |
| [Without Docker](#without-docker-windows) | You want to work on the code, on Windows | [Node 22+](https://nodejs.org) and [Python 3.13](https://www.python.org/downloads/) |

First get the code:

```bash
git clone <the address of this repository>
cd cartwell-ecommerce
```

Everything below starts in this folder. No `.env` file and no Razorpay account are needed for a first look.

### With Docker

```bash
docker compose up --build
```

| Open | What |
|---|---|
| http://localhost:8080 | The shop |
| http://localhost:8080/admin | The admin area |
| http://localhost:8080/api/docs/ | API documentation (Swagger) |
| http://localhost:8025 | Every email the app sends, with the sign-in codes |

| To | Run |
|---|---|
| See what is running | `docker compose ps` |
| Read the log of one part | `docker compose logs -f backend` |
| Restart after changing `.env` | `docker compose up -d` |
| Stop | `docker compose down` |
| Stop and delete all data | `docker compose down -v` |

### Without Docker (Windows)

One command starts every part. The first time it also downloads PostgreSQL and a mail catcher into `.local/`:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\dev.ps1
```

| Open | What |
|---|---|
| http://localhost:5173 | The shop |
| http://localhost:5173/admin | The admin area |
| http://localhost:5173/api/docs/ | API documentation (Swagger) |
| http://localhost:1080 | Every email the app sends, with the sign-in codes |

Press Ctrl+C to stop all of it. To start the parts yourself, see [Run each part by hand](#run-each-part-by-hand).

### Sign in

| Account | Email | Password |
|---|---|---|
| Admin | `admin@cartwell.example` | `cartwell-demo-2026` |
| Customer | `asha@example.com` | `cartwell-demo-2026` |

After the password you are asked for a 6 digit code. Read it on the emails page in the table above.

These are the accounts of the default settings. The admin's email is taken from `ADMIN_ALERT_EMAIL` and the password from
`DEMO_PASSWORD` when the demo data is made. So if `.env` sends [real emails](#send-real-emails), the admin is your own
address instead, and `admin@cartwell.example` does not exist.

## Run each part by hand

For work on the code, on Windows. Run `scripts\dev.ps1` once before this, because it installs everything, and stop it
with Ctrl+C. Then open one PowerShell terminal for each part. **In every new terminal, start with these two lines** in the
project folder. They load the settings:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
. .\scripts\env.ps1
```

| | Part | Commands | Address |
|---|---|---|---|
| 1 | Database (PostgreSQL) | `postgres -D .local\pgdata -p 5433` | port 5433 |
| 2 | Queue (a stand-in for Redis) | `python scripts\local_redis.py` | port 6380 |
| 3 | Mail catcher | `npx --prefix .local maildev --smtp 1025 --web 1080` | http://localhost:1080 |
| 4 | Backend | `cd backend`<br>`python manage.py migrate`<br>`python manage.py seed_demo`<br>`python manage.py runserver` | http://localhost:8000/api/docs/ |
| 5 | Payments worker | `cd backend`<br>`python -m celery -A config worker --queues payments --pool solo --hostname payments@local` | |
| 6 | Default worker (emails) | `cd backend`<br>`python -m celery -A config worker --queues default --pool solo --hostname default@local` | |
| 7 | Scheduler | `cd backend`<br>`python -m celery -A config beat --schedule ..\.local\beat` | |
| 8 | Frontend | `cd frontend`<br>`npm install`<br>`npm run dev` | http://localhost:5173 |

Start them in this order. `migrate` creates the tables and `seed_demo` adds the demo data: both are needed only the first
time. Without the workers the shop still opens, but no emails are sent, so nobody can sign in.

If you have Docker, one command replaces parts 1 to 3. The emails are then on http://localhost:8025.

```bash
docker compose up -d postgres redis mailpit
```

## Settings (`.env`)

The app runs without this file. Make one when you want real payments, real emails or a different setting:

```powershell
Copy-Item .env.example .env
```

| Setting | What to put there |
|---|---|
| `SECRET_KEY` | Any long random text. Required when `DEBUG=false`. |
| `DEMO_DATA` | `false` starts with an empty shop and only the admin. See [Start with an empty shop](#start-with-an-empty-shop). |
| `DEMO_PASSWORD` | The password of the two demo accounts. Used when the demo data is made. |
| `POSTGRES_*` | Name, user and password of the database. The defaults are fine. |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Your Razorpay **test** keys. Empty means the built-in payment window. |
| `RAZORPAY_WEBHOOK_SECRET` | The text you choose when adding the webhook at Razorpay. |
| `ORDER_HOLD_MINUTES` | How long an unpaid order keeps its stock. `1` is handy for a demo. |
| `EMAIL_*`, `DEFAULT_FROM_EMAIL` | The mail server. The default catches every email on your computer. |
| `ADMIN_ALERT_EMAIL` | Who gets the admin emails. Also the sign-in of the admin in the demo data. |

`.env` is never committed. Before going live: `DEBUG=false`, your own `SECRET_KEY` and passwords, https with
`COOKIE_SECURE=true`, a real mail server and live Razorpay keys. `python manage.py create_admin` makes the first
administrator.

### Start with an empty shop

To show everything from zero, put `DEMO_DATA=false` in `.env`. Then delete the data and start again. **This removes every
order, product and account:**

```bash
docker compose down -v
docker compose up -d
```

Sign in as the admin and go in this order: **Categories**, then **Products** (save one, then add its pictures), and check
**Delivery and COD**. The shop shows a product at once.

### Test payments

**Without keys**, a small window plays the part of Razorpay, so success, failure and pending can all be shown offline. The
code after that point is the same, and it cannot be switched on when `DEBUG=false`.

**With real Razorpay test keys:**

1. In the [Razorpay dashboard](https://dashboard.razorpay.com), switch to **Test Mode** and make a key under Account &
   Settings > API Keys. Put both parts in `.env` and restart.
2. Pay with Razorpay's public test details. No real money moves.

| Pay with | Details | Result |
|---|---|---|
| UPI | `success@razorpay` | Paid |
| UPI | `failure@razorpay` | Failed |
| Visa | `4100 2800 0000 1007`, any CVV, any future date | Enter a code of 4 to 10 digits to pay, or fewer than 4 to fail |
| Visa | `4100 2800 0008 0001`, any CVV, any future date | Failed: not enough money |

   More in Razorpay's lists of [test cards](https://razorpay.com/docs/payments/payments/test-card-details/) and
   [test UPI IDs](https://razorpay.com/docs/payments/payments/test-upi-details/).
3. For webhooks, Razorpay must reach your computer. Run `cloudflared tunnel --url http://localhost:8080`, then add
   `https://<your tunnel>/api/payments/webhook/` as a webhook with the events `payment.authorized`, `payment.captured` and
   `payment.failed`. Use the same secret in `RAZORPAY_WEBHOOK_SECRET`. Without it, payments still work: the browser and a
   background check confirm them.

Webhooks can also be tested without a tunnel. This sends the same signed event three times. Use the number of an order you
placed, after pressing Pay:

```bash
docker compose exec backend python manage.py send_test_webhook --order CW-00032 --times 3
```

### Send real emails

For Gmail, turn on 2-Step Verification, make an [app password](https://myaccount.google.com/apppasswords), and fill this in:

```ini
EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=587
EMAIL_USE_TLS=true
EMAIL_HOST_USER=you@gmail.com
EMAIL_HOST_PASSWORD=the 16 letters of the app password, without spaces
DEFAULT_FROM_EMAIL=Cartwell <you@gmail.com>
ADMIN_ALERT_EMAIL=you@gmail.com
```

Sign-in codes now go to real inboxes, so the demo addresses no longer work. Start with an empty database, so the demo data
is made again with your address. **This deletes all data of the shop:**

```bash
docker compose down -v
docker compose up -d
```

| Account | Email | Password | The code arrives in |
|---|---|---|---|
| Admin | your `ADMIN_ALERT_EMAIL` | `DEMO_PASSWORD` (`cartwell-demo-2026` if you did not change it) | that inbox |
| Customer | register one with another address you can read | your choice | that inbox |

Every admin alert, such as a new order or low stock, also goes to `ADMIN_ALERT_EMAIL`. The demo customers such as
`asha@example.com` cannot sign in, because their codes go to inboxes that do not exist.

Five wrong passwords lock that email for 15 minutes, also for an address that has no account. To make another
administrator, run `docker compose exec backend python manage.py create_admin --email you@example.com --mobile 9876543210`.

## What it does

**Accounts.** Register with an email code, sign in with password plus code, reset a password, sign out. Codes are hashed,
last 5 minutes, work once, allow 5 wrong tries and have limits per email and per address. Signing out, changing the
password or being switched off by an administrator ends the session at once.

**Roles.** Every endpoint names the role that may call it. A customer who asks for another customer's order gets a 404.

**Products.** Search, filters, sorting and pages in the shop and the admin area. The search waits until you stop typing,
cancels the request before it, and tries again when the connection fails. Pictures, categories, hiding and
deleting. Every change goes to an audit log that the database itself refuses to edit or delete.

**Orders.** Stock is taken when the order is placed, kept for 15 minutes, and given back if the payment fails, the time
runs out or the order is cancelled.

**Delivery and cash on delivery.** The admin sets the delivery options, their prices and the amount from which they are
free. Cash on delivery can be limited by amount and by category, and can have a fee. The PIN code fills in the city and
state. An order shows each step, the courier and the tracking number.

![An order](docs/images/order.webp)

**Payments.** The result can arrive from the browser, a webhook or a background check, in any order and more than once.
All three end in one function that counts each payment once.

**Emails.** 19 kinds, sent in the background, tried again on temporary errors, logged with their status.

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
  delivery/    delivery options, rules for cash, PIN codes
  payments/    Razorpay, webhooks, refunds
  emails/      messages, queue, delivery log
  dashboard/   the numbers on the first admin page
  core/        roles, errors, lists, alerts
frontend/src/
  features/    one folder per part of the site
  components/  buttons, inputs, dialogs, the logo
    filters/   one filter system for the shop and every admin list
  lib/         API client, types, formatting
```

## Tests

The backend tests need a running PostgreSQL. With Docker:

```bash
docker compose up -d postgres
```

Without Docker, run part 1 of [Run each part by hand](#run-each-part-by-hand). Then, in a terminal with the settings loaded:

```powershell
cd backend
python -m pytest
```

| To check | In | Run |
|---|---|---|
| The backend tests | `backend` | `python -m pytest` |
| The backend style | `backend` | `python -m ruff check .` |
| The frontend style | `frontend` | `npm run lint` |
| The frontend types and build | `frontend` | `npm run build` |
| A whole purchase, with Docker running | the project folder | `python scripts/smoke.py` |
| A whole purchase, without Docker | the project folder | `python scripts/smoke.py http://localhost:5173 http://localhost:1080` |

106 tests run on a real PostgreSQL, because row locks are what is being tested. The concurrency tests use real threads:
20 people buying the last 5 units, the same checkout sent 10 times, a browser and a webhook arriving together. I checked
that these tests fail when the matching lock is removed.

GitHub Actions runs the tests, the linters and the build, then starts the Docker setup and buys something in it.
