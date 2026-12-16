from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.decorators import api_view
from rest_framework.generics import get_object_or_404
from rest_framework.response import Response

from apps.core.errors import ApiError
from apps.core.lists import DatedListQuery, filter_dates, page_of, paginate, read_query
from apps.core.roles import allow_roles

from .models import EmailLog
from .tasks import send_email


class EmailLogSerializer(serializers.ModelSerializer):
    body = serializers.SerializerMethodField()

    class Meta:
        model = EmailLog
        fields = [
            "id",
            "kind",
            "to",
            "subject",
            "body",
            "status",
            "attempts",
            "last_error",
            "order",
            "sent_at",
            "created_at",
        ]

    def get_body(self, email) -> str:
        # An administrator must never be able to read somebody's sign-in code.
        return "Hidden: this email contains a one-time code." if email.has_code else email.body


class EmailQuery(DatedListQuery):
    status = serializers.ListField(child=serializers.ChoiceField(EmailLog.Status.choices), required=False)
    kind = serializers.CharField(required=False)


@extend_schema(tags=["Admin: emails"], parameters=[EmailQuery], responses=page_of(EmailLogSerializer))
@api_view(["GET"])
@allow_roles("admin")
def email_list(request):
    query = read_query(request, EmailQuery)
    emails = filter_dates(EmailLog.objects.defer("html"), query)
    if query.get("status"):
        emails = emails.filter(status__in=query["status"])
    if query.get("kind"):
        emails = emails.filter(kind__in=query["kind"])
    if query.get("search"):
        emails = emails.filter(Q(to__icontains=query["search"]) | Q(subject__icontains=query["search"]))
    return paginate(emails, query, EmailLogSerializer, request)


@extend_schema(tags=["Admin: emails"], request=None, responses=EmailLogSerializer)
@api_view(["POST"])
@allow_roles("admin")
def email_retry(request, email_id):
    email = get_object_or_404(EmailLog, id=email_id)
    if email.has_code:
        raise ApiError(409, "A one-time code cannot be sent again. The customer can ask for a new one.")

    # Only a failed email goes back to the queue, so a double click sends it once.
    with transaction.atomic():
        changed = EmailLog.objects.filter(id=email_id, status=EmailLog.Status.FAILED).update(
            status=EmailLog.Status.QUEUED, updated_at=timezone.now()
        )
        if not changed:
            raise ApiError(409, "Only a failed email can be sent again.")
        transaction.on_commit(lambda: send_email.delay(email_id), robust=True)

    email.refresh_from_db()
    return Response(EmailLogSerializer(email).data)
