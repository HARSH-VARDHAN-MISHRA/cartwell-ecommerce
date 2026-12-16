from django.conf import settings
from django.conf.urls.static import static
from django.http import JsonResponse
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView
from rest_framework.permissions import AllowAny

from apps.core.views import health

urlpatterns = [
    path("health/", health),
    path("api/auth/", include("apps.accounts.urls")),
    path("api/admin/customers/", include("apps.accounts.admin_urls")),
    path("api/", include("apps.core.urls")),
    path("api/", include("apps.catalog.urls")),
    path("api/", include("apps.delivery.urls")),
    path("api/", include("apps.orders.urls")),
    path("api/", include("apps.payments.urls")),
    path("api/", include("apps.emails.urls")),
    path("api/", include("apps.dashboard.urls")),
    path("api/schema/", SpectacularAPIView.as_view(permission_classes=[AllowAny]), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema", permission_classes=[AllowAny])),
]
if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)


def handler404(request, exception=None):
    return JsonResponse({"message": "This address does not exist."}, status=404)


def handler500(request):
    return JsonResponse({"message": "Something went wrong on our side. Please try again."}, status=500)
