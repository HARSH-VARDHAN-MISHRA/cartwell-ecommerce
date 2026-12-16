from django.db import migrations, models
from django.db.models import F, Q


def copy_total(apps, schema_editor):
    """Delivery was free until now, so the products made up the whole total."""
    apps.get_model("orders", "Order").objects.update(subtotal=F("total"))


def text():
    return models.CharField(blank=True, default="", max_length=60)


class Migration(migrations.Migration):
    dependencies = [("orders", "0001_initial")]

    operations = [
        migrations.AlterField(
            "order",
            "status",
            models.CharField(
                choices=[
                    ("pending_payment", "Waiting for payment"),
                    ("confirmed", "Confirmed"),
                    ("paid", "Paid"),
                    ("shipped", "Shipped"),
                    ("delivered", "Delivered"),
                    ("payment_failed", "Payment failed"),
                    ("expired", "Expired"),
                    ("cancelled", "Cancelled"),
                ],
                db_index=True,
                default="pending_payment",
                max_length=20,
            ),
        ),
        migrations.AlterField(
            "order", "expires_at", models.DateTimeField(blank=True, db_index=True, null=True)
        ),
        migrations.AddField(
            "order",
            "payment_method",
            models.CharField(
                choices=[("online", "Online"), ("cod", "Cash on delivery")], default="online", max_length=10
            ),
        ),
        migrations.AddField(
            "order",
            "subtotal",
            models.DecimalField(decimal_places=2, default=0, max_digits=12),
            preserve_default=False,
        ),
        migrations.AddField(
            "order", "shipping_charge", models.DecimalField(decimal_places=2, default=0, max_digits=8)
        ),
        migrations.AddField(
            "order", "cod_fee", models.DecimalField(decimal_places=2, default=0, max_digits=8)
        ),
        migrations.AddField("order", "shipping_name", text(), preserve_default=False),
        migrations.AddField("order", "shipping_estimate", text(), preserve_default=False),
        migrations.AddField("order", "courier", text(), preserve_default=False),
        migrations.AddField("order", "tracking_number", text(), preserve_default=False),
        migrations.RunPython(copy_total, migrations.RunPython.noop),
        migrations.AddConstraint(
            "order",
            models.CheckConstraint(
                condition=Q(total=F("subtotal") + F("shipping_charge") + F("cod_fee")),
                name="order_total_adds_up",
            ),
        ),
    ]
