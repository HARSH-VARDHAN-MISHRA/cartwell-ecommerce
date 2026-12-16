import random
import smtplib

import requests
from django.db import InterfaceError, OperationalError
from razorpay.errors import GatewayError, ServerError

MAX_TRIES = 5


def is_temporary(error):
    """True when trying again later could help: network, database away, 4xx SMTP, 5xx, 429."""
    if isinstance(error, smtplib.SMTPRecipientsRefused):
        return all(code < 500 for code, _ in error.recipients.values())
    if isinstance(error, smtplib.SMTPResponseException):
        return error.smtp_code < 500
    if isinstance(error, smtplib.SMTPServerDisconnected):
        return True
    if isinstance(error, (smtplib.SMTPException, requests.HTTPError)):
        return False
    # OSError covers timeouts, refused connections and every network error of `requests`.
    return isinstance(error, (OSError, OperationalError, InterfaceError, GatewayError, ServerError))


def wait_seconds(tries_so_far):
    """5, 10, 20, 40 seconds, with some randomness so that retries do not arrive together."""
    return 5 * 2**tries_so_far + random.randint(0, 5)
