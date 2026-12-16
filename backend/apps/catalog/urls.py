from django.urls import path

from . import admin_views, views

urlpatterns = [
    path("categories/", views.category_list),
    path("products/", views.product_list),
    path("products/<int:product_id>/", views.product_detail),
    path("admin/categories/", admin_views.category_list),
    path("admin/categories/<int:category_id>/", admin_views.category_detail),
    path("admin/products/", admin_views.product_list),
    path("admin/products/<int:product_id>/", admin_views.product_detail),
    path("admin/products/<int:product_id>/stock/", admin_views.product_stock),
    path("admin/products/<int:product_id>/images/", admin_views.product_images),
    path("admin/products/<int:product_id>/images/<int:image_id>/", admin_views.product_image_detail),
    path("admin/audit-logs/", admin_views.audit_log_list),
]
