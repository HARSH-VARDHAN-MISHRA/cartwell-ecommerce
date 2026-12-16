import math

from rest_framework import serializers
from rest_framework.response import Response


class ListQuery(serializers.Serializer):
    """Query parameters shared by every list."""

    page = serializers.IntegerField(min_value=1, required=False)
    page_size = serializers.IntegerField(min_value=1, max_value=100, required=False)
    search = serializers.CharField(required=False, allow_blank=True, max_length=100)


class DatedListQuery(ListQuery):
    created_from = serializers.DateField(required=False)
    created_to = serializers.DateField(required=False)


def read_query(request, query_class):
    """Check the query parameters. A wrong value is a 400 that names the parameter."""
    # partial=True: without it DRF reads a missing boolean in a query string as False.
    query = query_class(data=request.query_params, partial=True)
    query.is_valid(raise_exception=True)
    return query.validated_data


def filter_dates(rows, query):
    if "created_from" in query:
        rows = rows.filter(created_at__date__gte=query["created_from"])
    if "created_to" in query:
        rows = rows.filter(created_at__date__lte=query["created_to"])
    return rows


def paginate(rows, query, serializer_class, request):
    page = query.get("page", 1)
    size = query.get("page_size", 20)
    count = rows.count()
    results = rows[(page - 1) * size : page * size]
    return Response(
        {
            "count": count,
            "page": page,
            "total_pages": max(1, math.ceil(count / size)),
            "results": serializer_class(results, many=True, context={"request": request}).data,
        }
    )


def page_of(serializer_class):
    """Describes a page of results in the API docs."""
    name = serializer_class.__name__.removesuffix("Serializer")
    return type(
        f"{name}Page",
        (serializers.Serializer,),
        {
            "count": serializers.IntegerField(),
            "page": serializers.IntegerField(),
            "total_pages": serializers.IntegerField(),
            "results": serializer_class(many=True),
        },
    )
