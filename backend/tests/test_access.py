"""Who may call what. These tests walk through every URL, so a new one cannot be forgotten."""

import re

import pytest
from django.urls import get_resolver
from rest_framework.permissions import AllowAny

from .conftest import client_for


def api_urls():
    found = []

    def walk(patterns, prefix=""):
        for pattern in patterns:
            address = prefix + str(pattern.pattern)
            if hasattr(pattern, "url_patterns"):
                walk(pattern.url_patterns, address)
            elif address.startswith("api/"):
                view = getattr(pattern.callback, "cls", None) or pattern.callback.view_class
                permissions = pattern.callback.__dict__.get("initkwargs", {}).get("permission_classes")
                found.append((address, permissions or view.permission_classes))

    walk(get_resolver().url_patterns)
    return found


def test_every_view_says_who_may_call_it():
    assert len(api_urls()) > 40
    for address, [permission] in api_urls():
        roles = getattr(permission, "allowed_roles", None)
        assert roles or permission is AllowAny, f"{address} has no allow_roles and no AllowAny"
        if address.startswith("api/admin/"):
            assert roles == ("admin",), address


@pytest.mark.parametrize("method", ["get", "post", "patch", "delete"])
def test_customers_and_visitors_are_kept_out_of_every_admin_url(customer, method):
    for address, _ in api_urls():
        if address.startswith("api/admin/"):
            url = "/" + re.sub(r"<[^>]+>", "1", address)
            # 405 means this address does not know the method, so there is nothing to reach.
            assert getattr(customer.api, method)(url).status_code in (403, 405), url
            assert getattr(client_for(None), method)(url).status_code in (401, 405), url


def test_docs_and_health_are_open():
    visitor = client_for(None)
    assert visitor.get("/api/docs/").status_code == 200
    assert visitor.get("/api/schema/").status_code == 200
    assert visitor.get("/health/").json() == {"status": "ok"}
