from datetime import timedelta

from celery import shared_task
from django.core.mail import EmailMultiAlternatives
from django.db.models import F
from django.utils import timezone

from apps.core.models import Alert
from apps.core.retry import MAX_TRIES, is_temporary, wait_seconds

from .models import EmailLog

Status = EmailLog.Status


@shared_task(bind=True, max_retries=MAX_TRIES - 1)
def send_email(self, email_id):
    # 1. Claim the row. One conditional UPDATE, so two workers cannot both send it.
    claimed = EmailLog.objects.filter(id=email_id, status=Status.QUEUED).update(
        status=Status.SENDING, attempts=F("attempts") + 1, updated_at=timezone.now()
    )
    if not claimed:
        return
    email = EmailLog.objects.get(id=email_id)

    if email.send_before and email.send_before < timezone.now():
        # 2. A code that has expired is useless. Do not send it.
        email.status = Status.DROPPED
        email.last_error = "Not sent in time, so it was no longer useful."
    else:
        # 3. Send it.
        try:
            message = EmailMultiAlternatives(email.subject, email.body, to=[email.to])
            message.attach_alternative(email.html, "text/html")
            message.send()
            email.status = Status.SENT
            email.sent_at = timezone.now()
            email.last_error = ""
        except Exception as error:
            email.last_error = f"{type(error).__name__}: {error}"[:500]
            # 4a. A temporary problem: put it back and try again later.
            if is_temporary(error) and self.request.retries < self.max_retries:
                email.status = Status.QUEUED
                email.save()
                raise self.retry(countdown=wait_seconds(self.request.retries)) from error
            # 4b. A permanent problem, or no tries left.
            email.status = Status.FAILED
            Alert.objects.create(
                kind=Alert.Kind.EMAIL_FAILED,
                message=f"The '{email.kind}' email to {email.to} could not be sent.",
                order=email.order,
            )

    # 5. Never keep a one-time code after its email is finished.
    if email.has_code:
        email.body = email.html = ""
    email.save()


@shared_task
def requeue_lost_emails():
    """Find emails whose task was lost, for example because Redis or a worker was down."""
    old = timezone.now() - timedelta(minutes=10)
    lost = EmailLog.objects.filter(status__in=[Status.QUEUED, Status.SENDING], updated_at__lt=old)
    for email_id in list(lost.values_list("id", flat=True)[:500]):
        # updated_at moves too, so the next run does not pick the same row again at once.
        EmailLog.objects.filter(id=email_id, updated_at__lt=old).update(
            status=Status.QUEUED, updated_at=timezone.now()
        )
        send_email.delay(email_id)
