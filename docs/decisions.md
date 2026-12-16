# Why it is built this way

Each part says what could go wrong, what I chose, and what it costs.

## Stock

**Stock is taken when the order is placed, not when it is paid.**
If it were taken at payment, two people could pay for the last item and one would need a refund. The cost is that an
unpaid order holds stock, so it is released after 15 minutes.

**Only one function changes stock** (`change_stock` in `catalog/stock.py`). It locks the products, checks the numbers,
saves, and writes the audit log in one transaction. So there is no way to change stock without a log line. The database
also has a `stock >= 0` rule, in case a future mistake gets past the code.

**Products are locked in id order.** If one order locks A then B, and another locks B then A, they wait for each other
forever. With one fixed order that cannot happen. The wider order is also always the same: cart, order, payment, products.

**`stock_held` on the order.** Cancelling, a failed payment and the time limit can all try to give stock back, maybe at
the same moment. The flag is read and changed under the order's lock, so only the first one does it.

## Checkout

**An idempotency key and a cart lock, because they stop different things.** The key covers the same request sent twice:
a double click, or a retry after a lost connection. It returns the first order. The lock covers two different requests at
once, such as two open tabs. The second waits, finds an empty cart, and stops.

**The browser sends the total it showed.** The server always uses its own prices, but if they differ it says so instead
of charging an amount the customer never saw.

## Payments

**One function decides.** The browser, the webhook and a background check can each report a result. All three call
`apply_payment_result()`, which locks the order and the payment, reads them again, and ignores what is already done.

**"Failed" and then "captured" is possible.** UPI does this. A captured payment always wins. If the stock is still there
the order becomes paid. If it was sold in the meantime, the money goes back automatically and an alert is opened.

**Razorpay is never called inside a transaction.** A slow answer would keep rows locked and block other customers. The
payment row is saved first, and Razorpay is called after.

**The webhook only saves the event and answers.** A worker does the rest. The event id is unique in the database, so a
repeated delivery is one row with a counter. The signature is checked on the raw bytes before anything is read.

**The amount is checked again.** A valid signature proves who sent the message, not that the amount is right.

## Delivery and cash on delivery

**Cash orders skip the time limit.** The 15 minutes exist because an online order may never be paid. A cash order is a
firm promise, so it is confirmed at once and keeps its stock until it is delivered or cancelled.

**Cash counts as income only at the door.** Marking a cash order as delivered makes its payment row. Until then the
dashboard does not count it. If the customer refuses the parcel, the admin takes it back and the stock returns.

**The shop owner sets the rules, the server checks them.** Cash can be limited by amount and by category, and can have a
fee. Checkout asks the server whether cash is possible and shows its reason. The same function runs again when the order
is placed, so changing the request in the browser does not help.

**The order copies the delivery name, time and price.** Changing a price later must not change old orders. A database
rule checks that products + delivery + fee is the total.

**PIN codes go through our server.** It asks India Post's data first and OpenStreetMap second, and remembers the answer
for 30 days. If both are down, the customer types the city. A free service must never be able to stop a sale.

## Emails

**The email row is saved in the same transaction as the order.** Sending directly could announce an order that was then
rolled back. Saving a job in Redis could lose it. A row cannot be lost: if Redis is down, a job that runs every five
minutes finds the row and sends it.

This means an email can, rarely, arrive twice: if a worker stops after sending and before saving. The other choice is to
lose one, and a lost payment email is worse.

## Accounts

**Two tokens.** The access token lives 15 minutes and stays in memory, so a script injected in the page cannot find it
in storage. The refresh token is in an HttpOnly cookie that JavaScript cannot read, sent only to `/api/auth/`.

**Sessions are rows in the database**, checked on every request. That costs one small query, and makes signing out and
switching off an account work at once instead of after 15 minutes.

**Answers do not reveal who has an account.** Password reset says the same for a known and an unknown email. Codes are
stored as a keyed hash, and their text is removed from the email log after sending.

**No API can create an administrator.** Only a command on the server can.

## Shape of the code

**Django apps with plain function views.** Each view reads from top to bottom as numbered steps. I share code only where
a second copy would be dangerous: stock, payment results, emails, roles and errors.

**Two Celery queues,** so a pile of emails cannot delay a payment.

**No Redux.** Data from the server lives in React Query. The small rest, the signed-in user and messages, is in Zustand.
Filters live in the page address, so they survive a reload and can be shared.

## What I would improve next

1. **Razorpay live check.** Run the full flow with real test keys in CI, not only with the stand-in.
2. **Partial returns.** Today an order is cancelled as a whole. Refunding one item needs return records per line.
3. **Pictures in object storage** such as S3 with a CDN, so that more than one server can run.
4. **Better search.** PostgreSQL full text or trigram indexes when there are thousands of products. The search now scans.
5. **Monitoring.** Error reports, the length of the queues, and an alarm if beat stops.
6. **Browser tests** with Playwright for the most important flows. The API is covered, the screens are checked by hand.
7. **More shop features:** coupons, GST invoices, saved addresses, live courier tracking, product variants such as size.
8. **Finer roles** for staff, such as someone who may change stock but not refund.
9. **A content security policy** for the site, tested together with the Razorpay window.
