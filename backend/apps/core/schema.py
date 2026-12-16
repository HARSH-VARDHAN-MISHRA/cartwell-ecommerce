"""Small additions for the API docs."""

from drf_spectacular.contrib.rest_framework_simplejwt import SimpleJWTScheme
from drf_spectacular.openapi import AutoSchema


class SessionJWTScheme(SimpleJWTScheme):
    target_class = "apps.accounts.authentication.SessionJWTAuthentication"
    name = "accessToken"


class ApiSchema(AutoSchema):
    def get_operation_id(self):
        """Name each operation after its view function, for example `admin_order_list_get`."""
        name = self.view.__class__.__name__
        prefix = "admin_" if self.path.startswith("/api/admin/") else ""
        return f"{prefix}{name}_{self.method.lower()}"
