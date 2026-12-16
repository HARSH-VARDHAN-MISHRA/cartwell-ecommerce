from django.urls import path

from . import views

urlpatterns = [
    path("admin/alerts/", views.alert_list),
    path("admin/alerts/<int:alert_id>/resolve/", views.alert_resolve),
]
