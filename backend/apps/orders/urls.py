from django.urls import path

from . import admin_views, views

urlpatterns = [
    path("cart/", views.cart_detail),
    path("cart/items/<int:product_id>/", views.cart_item),
    path("orders/", views.order_list),
    path("orders/<int:order_id>/", views.order_detail),
    path("orders/<int:order_id>/cancel/", views.order_cancel),
    path("admin/orders/", admin_views.order_list),
    path("admin/orders/<int:order_id>/", admin_views.order_detail),
    path("admin/orders/<int:order_id>/ship/", admin_views.order_ship),
    path("admin/orders/<int:order_id>/deliver/", admin_views.order_deliver),
    path("admin/orders/<int:order_id>/cancel/", admin_views.order_cancel),
]
