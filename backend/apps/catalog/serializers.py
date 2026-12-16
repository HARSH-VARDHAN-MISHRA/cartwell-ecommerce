from PIL import Image
from rest_framework import serializers

from apps.core.lists import DatedListQuery, ListQuery

from .models import AuditLog, Category, Product, ProductImage


class CategorySerializer(serializers.ModelSerializer):
    product_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Category
        fields = ["id", "name", "slug", "is_active", "cod_allowed", "product_count"]
        read_only_fields = ["slug"]


class ProductImageSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()

    class Meta:
        model = ProductImage
        fields = ["id", "url", "position"]

    def get_url(self, image) -> str:
        return image.image.url  # relative: the shop and the images share one address


class CategoryRefSerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ["id", "name", "slug"]


class ProductSerializer(serializers.ModelSerializer):
    """What a shopper sees."""

    category = CategoryRefSerializer()
    images = ProductImageSerializer(many=True)

    class Meta:
        model = Product
        fields = ["id", "name", "sku", "description", "category", "price", "stock", "images"]


class AdminProductSerializer(ProductSerializer):
    class Meta:
        model = Product
        fields = [*ProductSerializer.Meta.fields, "low_stock_at", "is_active", "created_at", "updated_at"]


class ProductWriteSerializer(serializers.ModelSerializer):
    """`stock` is only for a new product. Later it changes through the stock endpoint."""

    stock = serializers.IntegerField(min_value=0, max_value=1_000_000, required=False)

    class Meta:
        model = Product
        fields = ["name", "sku", "description", "category", "price", "stock", "low_stock_at", "is_active"]
        extra_kwargs = {"price": {"min_value": 1}}

    def validate_sku(self, sku):
        sku = sku.upper()
        # Case does not matter, and the SKU of a deleted product stays taken.
        if Product.objects.filter(sku__iexact=sku).exclude(id=getattr(self.instance, "id", None)).exists():
            raise serializers.ValidationError("Another product already uses this SKU.")
        return sku


class StockChangeSerializer(serializers.Serializer):
    change = serializers.IntegerField(min_value=-1_000_000, max_value=1_000_000)
    reason = serializers.CharField(max_length=200)

    def validate_change(self, change):
        if change == 0:
            raise serializers.ValidationError("Enter how many to add or take away.")
        return change


class ImageUploadSerializer(serializers.Serializer):
    image = serializers.ImageField()

    def validate_image(self, image):
        if image.size > 5 * 1024 * 1024:
            raise serializers.ValidationError("The image must be smaller than 5 MB.")
        # Look at the content, not the name: a renamed file is not an image.
        if image.image.format not in ("JPEG", "PNG", "WEBP"):
            raise serializers.ValidationError("Use a JPG, PNG or WebP image.")
        if image.image.width * image.image.height > Image.MAX_IMAGE_PIXELS / 2:
            raise serializers.ValidationError("The image is too large. Please make it smaller.")
        extension = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}[image.image.format]
        image.name = f"image.{extension}"
        return image


class AuditLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = AuditLog
        fields = [
            "id",
            "product",
            "sku",
            "product_name",
            "action",
            "changes",
            "stock_before",
            "stock_after",
            "reason",
            "order",
            "actor_email",
            "created_at",
        ]


# --- Query parameters

SORTS = ["name", "price", "stock", "created_at"]
SORTS += [f"-{field}" for field in SORTS]


class ProductQuery(ListQuery):
    """Every filter is optional, and they combine. `category` may be repeated."""

    category = serializers.ListField(child=serializers.IntegerField(), required=False)
    price_min = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=0, required=False)
    price_max = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=0, required=False)
    in_stock = serializers.BooleanField(required=False)
    sort = serializers.ChoiceField(SORTS, required=False)


class AdminProductQuery(ProductQuery, DatedListQuery):
    sku = serializers.ListField(child=serializers.CharField(), required=False)
    stock_min = serializers.IntegerField(required=False)
    stock_max = serializers.IntegerField(required=False)
    is_active = serializers.BooleanField(required=False)
    low_stock = serializers.BooleanField(required=False)
    out_of_stock = serializers.BooleanField(required=False)
    has_image = serializers.BooleanField(required=False)


class AuditLogQuery(DatedListQuery):
    product = serializers.IntegerField(required=False)
    action = serializers.ListField(child=serializers.ChoiceField(AuditLog.Action.choices), required=False)
