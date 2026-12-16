from django.db.models import Count, Q
from drf_spectacular.utils import extend_schema
from rest_framework.decorators import api_view, permission_classes
from rest_framework.generics import get_object_or_404
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.core.lists import page_of, paginate, read_query

from .models import Category, Product
from .search import filter_products
from .serializers import CategorySerializer, ProductQuery, ProductSerializer

ON_SALE = Product.objects.filter(is_active=True, deleted_at=None, category__is_active=True)


@extend_schema(tags=["Shop"], responses=CategorySerializer(many=True))
@api_view(["GET"])
@permission_classes([AllowAny])
def category_list(request):
    on_sale = Q(products__is_active=True, products__deleted_at=None)
    categories = Category.objects.filter(is_active=True).annotate(
        product_count=Count("products", filter=on_sale)
    )
    return Response(CategorySerializer(categories, many=True).data)


@extend_schema(tags=["Shop"], parameters=[ProductQuery], responses=page_of(ProductSerializer))
@api_view(["GET"])
@permission_classes([AllowAny])
def product_list(request):
    query = read_query(request, ProductQuery)
    products = ON_SALE.select_related("category").prefetch_related("images")
    return paginate(filter_products(products, query), query, ProductSerializer, request)


@extend_schema(tags=["Shop"], responses=ProductSerializer)
@api_view(["GET"])
@permission_classes([AllowAny])
def product_detail(request, product_id):
    products = ON_SALE.select_related("category").prefetch_related("images")
    return Response(ProductSerializer(get_object_or_404(products, id=product_id)).data)
