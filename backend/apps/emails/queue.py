from django.conf import settings
from django.db import transaction
from django.template import Context, Template
from django.template.loader import render_to_string

from .messages import MESSAGES
from .models import EmailLog
from .tasks import send_email


def queue_email(kind, context, to=None, order=None, send_before=None):
    """Save the email, then send it in the background. Without `to` it goes to the administrator.

    The row is written in the caller's transaction, so an order and its email
    are either both saved or both not saved.
    """
    subject, heading, body = (
        Template(text).render(Context(context, autoescape=False)).strip() for text in MESSAGES[kind]
    )
    code = context.get("code")
    link = None
    if order:
        link = f"{settings.SITE_URL}/{'orders' if to else 'admin/orders'}/{order.id}"

    email = EmailLog.objects.create(
        kind=kind,
        to=to or settings.ADMIN_ALERT_EMAIL,
        subject=" ".join(subject.split())[:200],
        body=f"{body}\n\nCode: {code}" if code else body,
        html=render_to_string(
            "emails/layout.html", {"heading": heading, "body": body, "code": code, "link": link}
        ),
        order=order,
        send_before=send_before,
    )
    # robust=True: if Redis is down the request still succeeds, and requeue_lost_emails finds the row.
    transaction.on_commit(lambda: send_email.delay(email.id), robust=True)
    return email
