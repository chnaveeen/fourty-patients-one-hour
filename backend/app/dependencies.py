from fastapi import Query


class DomainError(Exception):
    """Structured domain exception mapped by centralized FastAPI error handlers."""

    def __init__(self, status_code: int, code: str, message: str):
        self.status_code = status_code
        self.code = code
        self.message = message
        super().__init__(message)


def pagination_params(
    page: int = Query(default=1, ge=1, description="1-based page number"),
    page_size: int = Query(default=20, ge=1, le=100, description="Items per page (1-100)"),
) -> tuple[int, int]:
    """Shared pagination dependency."""
    return page, page_size
