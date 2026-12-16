from django.db import migrations


def add(apps, schema_editor):
    ShippingMethod = apps.get_model("delivery", "ShippingMethod")
    ShippingMethod.objects.create(name="Standard", estimate="3 to 6 days", charge=49, free_above=499)
    ShippingMethod.objects.create(name="Express", estimate="1 to 2 days", charge=99)
    apps.get_model("delivery", "CodSettings").objects.create(pk=1)


class Migration(migrations.Migration):
    """A new shop can sell at once. The administrator changes these under Delivery."""

    dependencies = [("delivery", "0001_initial")]
    operations = [migrations.RunPython(add, migrations.RunPython.noop)]
