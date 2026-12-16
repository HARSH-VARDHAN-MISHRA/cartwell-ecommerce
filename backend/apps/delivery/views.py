import re

from drf_spectacular.utils import extend_schema
from rest_framework.decorators import api_view
from rest_framework.generics import get_object_or_404
from rest_framework.response import Response

from apps.core.errors import ApiError
from apps.core.roles import allow_roles
from apps.orders.models import CartItem

from .models import CodSettings, ShippingMethod
from .pincode import find_place
from .rules import cod_problem, shipping_charge
from .serializers import (
    CheckoutOptionsSerializer,
    CodSettingsSerializer,
    PlaceSerializer,
    ShippingMethodSerializer,
)


@extend_schema(tags=["Cart"], responses=CheckoutOptionsSerializer)
@api_view(["GET"])
@allow_roles("customer")
def checkout_options(request):
    """The delivery choices for this cart with their prices, and whether it can be paid in cash."""
    items = list(CartItem.objects.filter(cart__customer=request.user).select_related("product__category"))
    subtotal = sum(item.product.price * item.quantity for item in items)
    shipping = [
        {
            "id": method.id,
            "name": method.name,
            "estimate": method.estimate,
            "charge": shipping_charge(method, subtotal),
            "free_above": method.free_above,
        }
        for method in ShippingMethod.objects.filter(is_active=True)
    ]
    rules = CodSettings.load()
    problem = cod_problem(rules, items, subtotal)
    cod = {"available": problem is None, "problem": problem, "fee": rules.fee}
    return Response(CheckoutOptionsSerializer({"subtotal": subtotal, "shipping": shipping, "cod": cod}).data)


@extend_schema(tags=["Cart"], responses=PlaceSerializer)
@api_view(["GET"])
@allow_roles("customer")
def pincode_detail(request, pincode):
    """City and state of a PIN code. Only a help for typing: checkout works without it."""
    if not re.fullmatch(r"[1-9][0-9]{5}", pincode):
        raise ApiError(400, "Enter a 6 digit PIN code.")
    try:
        place = find_place(pincode)
    except LookupError as error:
        raise ApiError(
            503, "The PIN code service is not answering. Please type the city and state."
        ) from error
    if not place:
        raise ApiError(404, "We do not know this PIN code. Please check it.")
    return Response(place)


# --- Admin


@extend_schema(
    tags=["Admin: delivery"], request=ShippingMethodSerializer, responses=ShippingMethodSerializer(many=True)
)
@api_view(["GET", "POST"])
@allow_roles("admin")
def shipping_list(request):
    if request.method == "POST":
        form = ShippingMethodSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        form.save()
        return Response(form.data, status=201)
    return Response(ShippingMethodSerializer(ShippingMethod.objects.all(), many=True).data)


@extend_schema(tags=["Admin: delivery"], request=ShippingMethodSerializer, responses=ShippingMethodSerializer)
@api_view(["PATCH", "DELETE"])
@allow_roles("admin")
def shipping_detail(request, method_id):
    """Orders keep a copy of the name and the price, so a method can be changed or deleted at any time."""
    method = get_object_or_404(ShippingMethod, id=method_id)
    if request.method == "DELETE":
        method.delete()
        return Response(status=204)
    form = ShippingMethodSerializer(method, data=request.data, partial=True)
    form.is_valid(raise_exception=True)
    form.save()
    return Response(form.data)


@extend_schema(tags=["Admin: delivery"], request=CodSettingsSerializer, responses=CodSettingsSerializer)
@api_view(["GET", "PATCH"])
@allow_roles("admin")
def cod_settings(request):
    rules = CodSettings.load()
    if request.method == "PATCH":
        form = CodSettingsSerializer(rules, data=request.data, partial=True)
        form.is_valid(raise_exception=True)
        form.save()
    return Response(CodSettingsSerializer(rules).data)
