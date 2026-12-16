"""Real PostgreSQL, because row locks matter. No Redis, mail server or Razorpay needed."""

import os

os.environ.setdefault("SECRET_KEY", "a-long-secret-key-that-is-only-used-by-the-tests")
os.environ["DEBUG"] = "true"
os.environ["PAYMENT_SIMULATOR"] = "true"
os.environ["RAZORPAY_KEY_ID"] = ""
os.environ["RAZORPAY_WEBHOOK_SECRET"] = "webhook-secret-for-tests"
os.environ["TRUST_PROXY"] = "false"
os.environ["ORDER_HOLD_MINUTES"] = "15"

from config.settings import *  # noqa: E402, F403

CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
CELERY_TASK_ALWAYS_EAGER = True
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
DATABASES["default"]["CONN_MAX_AGE"] = 0  # noqa: F405
SITE_URL = "http://testserver"
