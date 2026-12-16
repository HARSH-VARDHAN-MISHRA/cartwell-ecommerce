from django.core.cache import cache
from django.db import connection
from django.http import JsonResponse
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.decorators import api_view
from rest_framework.generics import get_object_or_404
from rest_framework.response import Response

from .lists import ListQuery, page_of, paginate, read_query
from .models import Alert
from .roles import allow_roles


def health(request):
    """Used by Docker: is the app up, and can it reach the database and Redis?"""
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
        cache.set("health", 1, 5)
    except Exception:
        return JsonResponse({"status": "unavailable"}, status=503)
    return JsonResponse({"status": "ok"})


class AlertSerializer(serializers.ModelSerializer):
    resolved_by = serializers.CharField(source="resolved_by.email", default=None)

    class Meta:
        model = Alert
        fields = ["id", "kind", "message", "product", "order", "resolved_at", "resolved_by", "created_at"]


class AlertQuery(ListQuery):
    open = serializers.BooleanField(required=False)
    kind = serializers.ListField(child=serializers.ChoiceField(Alert.Kind.choices), required=False)


@extend_schema(tags=["Admin: alerts"], parameters=[AlertQuery], responses=page_of(AlertSerializer))
@api_view(["GET"])
@allow_roles("admin")
def alert_list(request):
    query = read_query(request, AlertQuery)
    alerts = Alert.objects.select_related("resolved_by")
    if "open" in query:
        alerts = alerts.filter(resolved_at__isnull=query["open"])
    if query.get("kind"):
        alerts = alerts.filter(kind__in=query["kind"])
    if query.get("search"):
        alerts = alerts.filter(message__icontains=query["search"])
    return paginate(alerts, query, AlertSerializer, request)


@extend_schema(tags=["Admin: alerts"], request=None, responses=AlertSerializer)
@api_view(["POST"])
@allow_roles("admin")
def alert_resolve(request, alert_id):
    # Only an open alert changes, so the first administrator's name stays on it.
    Alert.objects.filter(id=alert_id, resolved_at=None).update(
        resolved_at=timezone.now(), resolved_by=request.user
    )
    return Response(AlertSerializer(get_object_or_404(Alert, id=alert_id)).data)
