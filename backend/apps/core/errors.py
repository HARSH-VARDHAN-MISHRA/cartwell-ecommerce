import logging

from django.core.exceptions import PermissionDenied
from django.http import Http404
from rest_framework import exceptions
from rest_framework.response import Response

logger = logging.getLogger(__name__)


class ApiError(exceptions.APIException):
    """An error with a message that is safe, and useful, to show to a person."""

    def __init__(self, status_code, message, **extra):
        super().__init__(message)
        self.status_code = status_code
        self.message = message
        self.extra = extra


class TooManyRequests(ApiError):
    def __init__(self, message, wait_seconds):
        super().__init__(429, message, retry_after=wait_seconds)


def exception_handler(exc, context):
    """Give every error the same shape: {"message": "...", "errors": {"field": ["..."]}}."""
    if isinstance(exc, ApiError):
        headers = {"Retry-After": str(exc.extra["retry_after"])} if "retry_after" in exc.extra else None
        return Response({"message": exc.message, **exc.extra}, status=exc.status_code, headers=headers)

    if isinstance(exc, exceptions.ValidationError):
        if not isinstance(exc.detail, dict):
            return Response({"message": str(exc.detail[0])}, status=400)
        general = exc.detail.get("non_field_errors")
        message = str(general[0]) if general else "Please check the highlighted fields."
        errors = {field: problem for field, problem in exc.detail.items() if field != "non_field_errors"}
        return Response({"message": message, "errors": errors}, status=400)

    if isinstance(exc, (exceptions.NotAuthenticated, exceptions.AuthenticationFailed)):
        return Response(
            {"message": "Please sign in to continue."}, status=401, headers={"WWW-Authenticate": "Bearer"}
        )
    if isinstance(exc, (exceptions.PermissionDenied, PermissionDenied)):
        return Response({"message": "You do not have access to this."}, status=403)
    if isinstance(exc, (exceptions.NotFound, Http404)):
        return Response({"message": "We could not find what you asked for."}, status=404)
    if isinstance(exc, exceptions.APIException):
        return Response({"message": str(exc.detail)}, status=exc.status_code)

    # A bug. Log it in full, but never show the details to the caller.
    logger.error("Unhandled error in %s", context["view"].__class__.__name__, exc_info=exc)
    return Response({"message": "Something went wrong on our side. Please try again."}, status=500)
