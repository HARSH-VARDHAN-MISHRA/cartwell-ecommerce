from rest_framework.permissions import BasePermission


def allow_roles(*roles):
    """Put this directly above a view to say who may call it."""

    class HasRole(BasePermission):
        allowed_roles = roles

        def has_permission(self, request, view):
            return bool(request.user and request.user.role in roles)

    def decorator(view):
        view.permission_classes = [HasRole]
        return view

    return decorator
