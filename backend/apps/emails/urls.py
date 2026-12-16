from django.urls import path

from . import views

urlpatterns = [
    path("admin/emails/", views.email_list),
    path("admin/emails/<int:email_id>/retry/", views.email_retry),
]
