from django.urls import path

from . import views

urlpatterns = [
    path("orders/<int:order_id>/pay/", views.order_pay),
    path("orders/<int:order_id>/verify/", views.order_verify),
    path("orders/<int:order_id>/refresh-payment/", views.order_refresh_payment),
    path("payments/webhook/", views.webhook),
    path("payments/simulator/", views.simulator),
    path("admin/payments/", views.payment_list),
    path("admin/webhook-events/", views.webhook_event_list),
]
