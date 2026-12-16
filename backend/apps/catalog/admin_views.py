from django.db import transaction
from django.db.models import Count, F, Q
from django.utils import timezone
from django.utils.text import slugify
from drf_spectacular.utils import extend_schema
from rest_framework.decorators import api_view, parser_classes
from rest_framework.generics import get_object_or_404
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response

from apps.core.errors import ApiError
from apps.core.lists import filter_dates, page_of, paginate, read_query
from apps.core.models import Alert
from apps.core.roles import allow_roles
from apps.emails.queue import queue_email

from .models import AuditLog, Category, Product, ProductImage
from .search import filter_products
from .serializers import (
    AdminProductQuery,
    AdminProductSerializer,
    AuditLogQuery,
    AuditLogSerializer,
    CategorySerializer,
    ImageUploadSerializer,
    ProductWriteSerializer,
    StockChangeSerializer,
)
from .stock import change_stock

PRODUCTS = Product.objects.filter(deleted_at=None).select_related("category").prefetch_related("images")


def write_log(product, action, actor, changes):
    """Log a change to a product's details. Stock changes are logged by change_stock()."""
    AuditLog.objects.create(
        product=product,
        sku=product.sku,
        product_name=product.name,
        action=action,
        changes=changes,
        stock_before=product.stock,
        stock_after=product.stock,
        actor=actor,
        actor_email=actor.email,
    )


# --- Categories


@extend_schema(
    tags=["Admin: categories"], request=CategorySerializer, responses=CategorySerializer(many=True)
)
@api_view(["GET", "POST"])
@allow_roles("admin")
def category_list(request):
    if request.method == "POST":
        form = CategorySerializer(data=request.data)
        form.is_valid(raise_exception=True)
        slug = slugify(form.validated_data["name"])
        if not slug or Category.objects.filter(slug=slug).exists():
            error = {"name": ["Please choose a different name."]}
            raise ApiError(400, "Please check the highlighted fields.", errors=error)
        form.save(slug=slug)
        return Response(form.data, status=201)

    categories = Category.objects.annotate(
        product_count=Count("products", filter=Q(products__deleted_at=None))
    )
    return Response(CategorySerializer(categories, many=True).data)


@extend_schema(tags=["Admin: categories"], request=CategorySerializer, responses=CategorySerializer)
@api_view(["PATCH", "DELETE"])
@allow_roles("admin")
def category_detail(request, category_id):
    category = get_object_or_404(Category, id=category_id)
    if request.method == "DELETE":
        # Deleted products count too: the audit log and old orders still point at them.
        if category.products.exists():
            raise ApiError(409, "This category has products. Move them first, or switch the category off.")
        category.delete()
        return Response(status=204)

    form = CategorySerializer(category, data=request.data, partial=True)
    form.is_valid(raise_exception=True)
    form.save()
    return Response(form.data)


# --- Products


@extend_schema(
    methods=["GET"],
    tags=["Admin: products"],
    parameters=[AdminProductQuery],
    responses=page_of(AdminProductSerializer),
)
@extend_schema(
    methods=["POST"],
    tags=["Admin: products"],
    request=ProductWriteSerializer,
    responses={201: AdminProductSerializer},
)
@api_view(["GET", "POST"])
@allow_roles("admin")
def product_list(request):
    if request.method == "POST":
        form = ProductWriteSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        first_stock = form.validated_data.pop("stock", 0)
        with transaction.atomic():
            # Saved with no stock first, so that the first stock is logged like every other change.
            product = form.save(stock=0)
            changes = {field: {"old": None, "new": str(value)} for field, value in form.data.items()}
            changes["category"]["new"] = product.category.name
            changes.pop("stock", None)
            write_log(product, AuditLog.Action.CREATED, request.user, changes)
            if first_stock:
                [product] = change_stock({product.id: first_stock}, "First stock", actor=request.user)
            queue_email("admin_product_created", {"product": product, "actor": request.user.email})
        return Response(AdminProductSerializer(PRODUCTS.get(id=product.id)).data, status=201)

    # 1. Read the parameters.
    query = read_query(request, AdminProductQuery)
    products = filter_dates(PRODUCTS, query)

    # 2. The filters only administrators have.
    if query.get("sku"):
        products = products.filter(sku__in=[sku.upper() for sku in query["sku"]])
    if "stock_min" in query:
        products = products.filter(stock__gte=query["stock_min"])
    if "stock_max" in query:
        products = products.filter(stock__lte=query["stock_max"])
    if "is_active" in query:
        products = products.filter(is_active=query["is_active"])
    if "low_stock" in query:
        low = Q(stock__lte=F("low_stock_at"))
        products = products.filter(low if query["low_stock"] else ~low)
    if "out_of_stock" in query:
        products = products.filter(stock=0) if query["out_of_stock"] else products.filter(stock__gt=0)
    if "has_image" in query:
        with_image = ProductImage.objects.values("product")
        products = (
            products.filter(id__in=with_image) if query["has_image"] else products.exclude(id__in=with_image)
        )

    # 3. The filters, search and sort shared with the shop.
    return paginate(filter_products(products, query), query, AdminProductSerializer, request)


@extend_schema(tags=["Admin: products"], request=ProductWriteSerializer, responses=AdminProductSerializer)
@api_view(["GET", "PATCH", "DELETE"])
@allow_roles("admin")
def product_detail(request, product_id):
    if request.method == "GET":
        return Response(AdminProductSerializer(get_object_or_404(PRODUCTS, id=product_id)).data)

    with transaction.atomic():
        product = get_object_or_404(
            Product.objects.select_for_update(of=("self",)).select_related("category"),
            id=product_id,
            deleted_at=None,
        )

        if request.method == "DELETE":
            product.deleted_at = timezone.now()
            product.is_active = False
            product.save(update_fields=["deleted_at", "is_active", "updated_at"])
            write_log(product, AuditLog.Action.DELETED, request.user, {})
            Alert.objects.filter(product=product, resolved_at=None).update(resolved_at=timezone.now())
            queue_email("admin_product_deleted", {"product": product, "actor": request.user.email})
            return Response(status=204)

        form = ProductWriteSerializer(product, data=request.data, partial=True)
        form.is_valid(raise_exception=True)
        if "stock" in form.validated_data:
            error = {"stock": ["Change stock with the stock button, so that the reason is saved."]}
            raise ApiError(400, "Please check the highlighted fields.", errors=error)

        # Keep only what is really different.
        changes = {}
        for field, new in form.validated_data.items():
            old = getattr(product, field)
            if old != new:
                old, new = (old.name, new.name) if field == "category" else (str(old), str(new))
                changes[field] = {"old": old, "new": new}
        if changes:
            form.save()
            write_log(product, AuditLog.Action.UPDATED, request.user, changes)
            queue_email(
                "admin_product_updated",
                {"product": product, "changes": changes, "actor": request.user.email},
            )
    return Response(AdminProductSerializer(PRODUCTS.get(id=product_id)).data)


@extend_schema(tags=["Admin: products"], request=StockChangeSerializer, responses=AdminProductSerializer)
@api_view(["POST"])
@allow_roles("admin")
def product_stock(request, product_id):
    """Send the difference, not a new total. Two administrators then never overwrite each other."""
    form = StockChangeSerializer(data=request.data)
    form.is_valid(raise_exception=True)
    get_object_or_404(PRODUCTS, id=product_id)
    with transaction.atomic():
        [product] = change_stock(
            {product_id: form.validated_data["change"]}, form.validated_data["reason"], actor=request.user
        )
        queue_email(
            "admin_stock_changed",
            {"product": product, "actor": request.user.email, **form.validated_data},
        )
    return Response(AdminProductSerializer(PRODUCTS.get(id=product_id)).data)


@extend_schema(
    tags=["Admin: products"],
    request={"multipart/form-data": ImageUploadSerializer},
    responses={201: AdminProductSerializer},
)
@api_view(["POST"])
@parser_classes([MultiPartParser])
@allow_roles("admin")
def product_images(request, product_id):
    product = get_object_or_404(PRODUCTS, id=product_id)
    form = ImageUploadSerializer(data=request.data)
    form.is_valid(raise_exception=True)
    if product.images.count() >= 8:
        raise ApiError(409, "A product can have at most 8 images.")
    with transaction.atomic():
        image = ProductImage.objects.create(
            product=product, image=form.validated_data["image"], position=product.images.count()
        )
        write_log(
            product, AuditLog.Action.UPDATED, request.user, {"image": {"old": None, "new": image.image.name}}
        )
    return Response(AdminProductSerializer(PRODUCTS.get(id=product_id)).data, status=201)


@extend_schema(tags=["Admin: products"], responses={204: None})
@api_view(["DELETE"])
@allow_roles("admin")
def product_image_detail(request, product_id, image_id):
    image = get_object_or_404(ProductImage, id=image_id, product_id=product_id)
    with transaction.atomic():
        write_log(
            image.product,
            AuditLog.Action.UPDATED,
            request.user,
            {"image": {"old": image.image.name, "new": None}},
        )
        image.delete()
        # The file goes only after the row is really gone.
        transaction.on_commit(lambda: image.image.storage.delete(image.image.name), robust=True)
    return Response(status=204)


@extend_schema(tags=["Admin: audit log"], parameters=[AuditLogQuery], responses=page_of(AuditLogSerializer))
@api_view(["GET"])
@allow_roles("admin")
def audit_log_list(request):
    query = read_query(request, AuditLogQuery)
    logs = filter_dates(AuditLog.objects.all(), query)
    if "product" in query:
        logs = logs.filter(product=query["product"])
    if query.get("action"):
        logs = logs.filter(action__in=query["action"])
    if query.get("search"):
        text = query["search"]
        logs = logs.filter(
            Q(sku__icontains=text)
            | Q(product_name__icontains=text)
            | Q(actor_email__icontains=text)
            | Q(reason__icontains=text)
        )
    return paginate(logs, query, AuditLogSerializer, request)
