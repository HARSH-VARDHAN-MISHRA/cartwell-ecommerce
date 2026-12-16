import os
import random
import uuid
from datetime import timedelta
from pathlib import Path

from django.conf import settings
from django.core.files import File
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.catalog.models import Category, Product, ProductImage
from apps.catalog.stock import change_stock
from apps.delivery.models import CodSettings, ShippingMethod
from apps.delivery.rules import shipping_charge
from apps.orders.models import Order, OrderItem
from apps.payments.models import Payment

IMAGES = Path(settings.BASE_DIR) / "seed" / "images"

# SKU, name, price, stock, description
PRODUCTS = {
    "Kitchen": [
        ("KIT-101", "Chai Glasses, Set of 3", 249, 64, "Ribbed cutting-chai glasses, 120 ml each. Thick at the base so they stay steady, and thin at the rim. Safe with boiling tea."),
        ("KIT-102", "Dotted Enamel Mug", 349, 38, "A 350 ml steel mug with a hard enamel coat. Goes on the stove, in the sink and on a camping trip. The rim is sealed in red."),
        ("KIT-103", "Copper Water Bottle", 899, 22, "Pure copper, 950 ml, with a leak-proof screw cap. Rinse with lemon and salt once a week to keep it bright."),
        ("KIT-104", "Masala Dabba", 1299, 15, "Seven small steel bowls inside one round box, with a spoon. Everything for the tadka within reach. 20 cm wide."),
    ],
    "Desk": [
        ("DSK-201", "Yellow Desk Lamp", 1899, 12, "Two joints, one heavy base, and a head that turns all the way round. Takes any E27 bulb up to 40 W. The cord is 1.8 m long."),
        ("DSK-202", "Hardbound Notebook", 299, 120, "192 ruled pages of 90 gsm paper that ink does not bleed through. Lies flat when open. A5, with an elastic band and a ribbon."),
        ("DSK-203", "Pencil Pot", 199, 45, "A white enamel pot with a hand-painted blue border. 8 cm wide, 10 cm tall. Pencils are not included."),
        ("DSK-204", "Twin Bell Alarm Clock", 749, 4, "A real hammer between two real bells. Runs for about a year on one AA cell. The hands glow in the dark."),
    ],
    "Home": [
        ("HOM-301", "Terracotta Planter", 449, 30, "Hand-thrown clay with a drainage hole. 18 cm across the top. Clay breathes, so roots stay healthy. The plant is not included."),
        ("HOM-302", "Pillar Candles, Pair", 399, 26, "Two slow-burning candles, one tall and one short, with the brass tray. About 40 hours of light from each. No added scent."),
        ("HOM-303", "Block Print Cushion", 599, 18, "Cotton cover printed by hand with carved wooden blocks, so no two are exactly alike. 40 x 40 cm, with the filling."),
        ("HOM-304", "Clay Water Pot", 649, 5, "A 7 litre matka that keeps water cool without electricity. Soak it overnight before the first use."),
    ],
    "Carry": [
        ("CRY-401", "Sun Canvas Tote", 399, 80, "Heavy 12 oz canvas with stitched handles. Holds a week of vegetables or a laptop. Machine washable."),
        ("CRY-402", "Three Tier Tiffin", 999, 20, "Three stacked steel boxes with a locking frame. Rice, dal and sabzi stay apart until lunch. 1.2 litres in all."),
        ("CRY-403", "Big Umbrella", 699, 0, "Eight fibreglass ribs that bend in the wind and spring back. 120 cm wide: enough for two people who like each other."),
        ("CRY-404", "Day Backpack", 1799, 16, "22 litres, a padded 15 inch laptop sleeve, and two side pockets that really hold a bottle. Water-resistant cotton."),
    ],
}  # fmt: skip

PEOPLE = [
    ("Priya Nair", "Kochi", "Kerala", "682001"),
    ("Rahul Verma", "Lucknow", "Uttar Pradesh", "226001"),
    ("Meera Iyer", "Chennai", "Tamil Nadu", "600004"),
    ("Arjun Singh", "Jaipur", "Rajasthan", "302001"),
    ("Sana Khan", "Hyderabad", "Telangana", "500001"),
    ("Dev Patel", "Ahmedabad", "Gujarat", "380001"),
]


class Command(BaseCommand):
    help = (
        "Fill an empty database with a demo shop: products, people and two weeks of orders. "
        "With DEMO_DATA=false it only makes the administrator, and the shop starts empty."
    )

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("Demo data is only for DEBUG mode: its passwords are public.")
        if os.getenv("DEMO_DATA", "true").strip().lower() in ("0", "false", "no", "off"):
            if not User.objects.filter(role=User.Role.ADMIN).exists():
                self.make_user("Shop Admin", settings.ADMIN_ALERT_EMAIL, "8000000001", User.Role.ADMIN)
                self.stdout.write(self.style.SUCCESS("An empty shop is ready, with one administrator."))
            return
        if Product.objects.exists():
            self.stdout.write("There are products already, so nothing was changed.")
            return
        self.random = random.Random(7)  # the same shop every time
        with transaction.atomic():
            admin = self.make_user("Shop Admin", settings.ADMIN_ALERT_EMAIL, "8000000001", User.Role.ADMIN)
            self.make_user("Asha Rao", "asha@example.com", "9000000001")
            people = [
                self.make_user(name, f"{name.split()[0].lower()}@example.com", f"90000000{number:02d}")
                for number, (name, *_) in enumerate(PEOPLE, start=11)
            ]
            final_stock = self.make_products()
            orders = self.plan_orders()

            # Enough first stock for every sale, so each product ends with the number listed above.
            sold = dict.fromkeys(final_stock, 0)
            for *_, lines in orders:
                for product_id, quantity in lines:
                    sold[product_id] += quantity
            first = {pk: stock + sold[pk] for pk, stock in final_stock.items() if stock + sold[pk]}
            change_stock(first, "First stock", actor=admin)
            for number, (days, status, lines) in enumerate(orders):
                index = number % len(people)
                self.make_order(number, people[index], PEOPLE[index], days, status, lines)
        self.stdout.write(self.style.SUCCESS("The demo shop is ready."))
        self.stdout.write(f"Admin: {admin.email}   Customer: asha@example.com")
        self.stdout.write("Password for both: DEMO_PASSWORD in .env")

    def make_user(self, name, email, mobile, role=User.Role.CUSTOMER):
        user = User(full_name=name, email=email, mobile=mobile, role=role, is_active=True)
        user.email_verified_at = timezone.now()
        user.set_password(os.getenv("DEMO_PASSWORD") or "cartwell-demo-2026")
        user.save()
        return user

    def make_products(self):
        final_stock = {}
        for category_name, rows in PRODUCTS.items():
            category = Category.objects.create(name=category_name, slug=category_name.lower())
            for sku, name, price, stock, description in rows:
                product = Product.objects.create(
                    sku=sku, name=name, price=price, description=description, category=category
                )
                with open(IMAGES / f"{sku}.webp", "rb") as picture:
                    ProductImage.objects.create(product=product, image=File(picture, name=f"{sku}.webp"))
                final_stock[product.id] = stock
        return final_stock

    def plan_orders(self):
        """(days ago, status, [(product, quantity)]) with more orders on recent days."""
        ids = list(Product.objects.order_by("id").values_list("id", flat=True))
        plan = []
        for days in range(13, 0, -1):
            for _ in range(self.random.randint(1, 3)):
                lines = [
                    (pk, self.random.randint(1, 2))
                    for pk in self.random.sample(ids, self.random.randint(1, 3))
                ]
                plan.append((days, "delivered" if days > 5 else "shipped" if days > 2 else "paid", lines))
        return plan

    def make_order(self, number, user, person, days, status, lines):
        name, city, state, pincode = person
        when = timezone.now() - timedelta(days=days, minutes=self.random.randint(0, 600))
        products = Product.objects.in_bulk([pk for pk, _ in lines])
        subtotal = sum(products[pk].price * quantity for pk, quantity in lines)
        shipping = ShippingMethod.objects.order_by("id").first()
        charge = shipping_charge(shipping, subtotal)
        # Every third order is paid in cash, so its money only arrives with the parcel.
        is_cod = number % 3 == 2
        if is_cod and status == "paid":
            status = "confirmed"
        delivered = when + timedelta(days=4) if status == "delivered" else None
        paid = delivered if is_cod else when
        fee = CodSettings.load().fee if is_cod else 0
        total = subtotal + charge + fee
        order = Order.objects.create(
            customer=user,
            status=status,
            payment_method=Order.PaymentMethod.COD if is_cod else Order.PaymentMethod.ONLINE,
            subtotal=subtotal,
            shipping_charge=charge,
            cod_fee=fee,
            total=total,
            shipping_name=shipping.name,
            shipping_estimate=shipping.estimate,
            idempotency_key=uuid.uuid4(),
            stock_held=True,
            expires_at=None if is_cod else when + timedelta(minutes=15),
            paid_at=paid,
            shipped_at=when + timedelta(days=1) if status in ("shipped", "delivered") else None,
            delivered_at=delivered,
            ship_name=name,
            ship_phone=user.mobile,
            ship_address="Demo address, Main Road",
            ship_city=city,
            ship_state=state,
            ship_pincode=pincode,
        )
        change_stock({pk: -quantity for pk, quantity in lines}, f"Sold in {order.number}", user, order)
        for pk, quantity in lines:
            product = products[pk]
            OrderItem.objects.create(
                order=order,
                product=product,
                name=product.name,
                sku=product.sku,
                price=product.price,
                quantity=quantity,
            )
        # created_at is set automatically, so move it back afterwards.
        Order.objects.filter(id=order.id).update(created_at=when)
        method = "cod" if is_cod else self.random.choice(["upi", "upi", "card", "netbanking"])
        if not paid:
            return
        payment = Payment.objects.create(
            order=order,
            amount=total,
            status=Payment.Status.CAPTURED,
            method=method,
            razorpay_order_id=None if is_cod else f"order_demo_{order.id}",
            razorpay_payment_id=None if is_cod else f"pay_demo_{order.id}",
            verified_at=paid,
            raw={"note": "Made by seed_demo"},
        )
        Payment.objects.filter(id=payment.id).update(created_at=paid)
