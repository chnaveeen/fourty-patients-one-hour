from fastapi import Query


def pagination_params(
    page: int = Query(default=1, ge=1, description="1-based page number"),
    page_size: int = Query(default=20, ge=1, le=100, description="Items per page (1-100)"),
) -> tuple[int, int]:
    """Shared pagination dependency."""
    return page, page_size
