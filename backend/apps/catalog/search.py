import re

from django.db.models import Case, F, IntegerField, TextField, Value, When
from django.db.models.functions import Concat, Lower, Replace


def filter_products(products, query):
    """The filters, search and sort that the shop and the admin list share."""
    if query.get("category"):
        products = products.filter(category__in=query["category"])
    if "price_min" in query:
        products = products.filter(price__gte=query["price_min"])
    if "price_max" in query:
        products = products.filter(price__lte=query["price_max"])
    if "in_stock" in query:
        products = products.filter(stock__gt=0) if query["in_stock"] else products.filter(stock=0)

    order = []
    text = query.get("search", "").lower()
    if text:
        # Compare without spaces, "-" and "_", so that "AB-100" finds "AB100".
        # "|" keeps the fields apart: a word must match inside one of them.
        haystack = Lower(
            Concat(
                "name",
                Value("|"),
                "sku",
                Value("|"),
                "description",
                Value("|"),
                "category__name",
                output_field=TextField(),
            )
        )
        for character in (" ", "-", "_"):
            haystack = Replace(haystack, Value(character), Value(""), output_field=TextField())
        products = products.annotate(haystack=haystack)
        # Every word must match, but each one may match a different field.
        for word in text.split():
            word = re.sub(r"[-_|]", "", word)
            if word:
                products = products.filter(haystack__contains=word)
        # An exact SKU comes first.
        products = products.annotate(
            exact=Case(When(sku__iexact=text.strip(), then=0), default=1, output_field=IntegerField())
        )
        order.append("exact")

    sort = query.get("sort", "-created_at")
    order.append(F(sort[1:]).desc() if sort.startswith("-") else F(sort).asc())
    # Always end with the id. Without it, equal rows can repeat or go missing between pages.
    return products.order_by(*order, "-id")
