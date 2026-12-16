from django.urls import path

from . import admin_views

urlpatterns = [
    path("", admin_views.customer_list),
    path("<int:customer_id>/", admin_views.customer_detail),
]
