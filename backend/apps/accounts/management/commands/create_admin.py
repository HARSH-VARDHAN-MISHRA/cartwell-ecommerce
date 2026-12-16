import getpass
import os

from django.contrib.auth.password_validation import validate_password
from django.core.management.base import BaseCommand
from django.utils import timezone

from apps.accounts.models import User


class Command(BaseCommand):
    help = "Create an administrator. This is the only way to make one: no API can do it."

    def add_arguments(self, parser):
        parser.add_argument("--email", required=True)
        parser.add_argument("--name", default="Administrator")
        parser.add_argument("--mobile", required=True)

    def handle(self, *args, **options):
        # Not an argument: arguments are saved in the shell history.
        password = os.getenv("ADMIN_PASSWORD") or getpass.getpass("Password: ")
        validate_password(password)
        user = User(
            email=options["email"].lower(),
            full_name=options["name"],
            mobile=options["mobile"],
            role=User.Role.ADMIN,
            is_active=True,
            email_verified_at=timezone.now(),
        )
        user.set_password(password)
        user.full_clean()
        user.save()
        self.stdout.write(self.style.SUCCESS(f"Administrator {user.email} is ready."))
