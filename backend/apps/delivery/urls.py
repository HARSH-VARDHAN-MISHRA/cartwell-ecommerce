from django.urls import path

from . import views

urlpatterns = [
    path("checkout/options/", views.checkout_options),
    path("pincode/<str:pincode>/", views.pincode_detail),
    path("admin/shipping-methods/", views.shipping_list),
    path("admin/shipping-methods/<int:method_id>/", views.shipping_detail),
    path("admin/cod-settings/", views.cod_settings),
]
