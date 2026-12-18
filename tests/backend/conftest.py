from collections.abc import Generator
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from backend.app import create_app
from backend.app.config import get_settings
from backend.app.database import create_db_engine, get_db, init_db
from backend.app.models.user import Staff
from backend.app.security.authentication import create_access_token, hash_password
from backend.app.security.authorization import AccountStatus, StaffRole


@pytest.fixture(autouse=True)
def _isolate_offline_gemini_key(monkeypatch):
    """Ensure offline backend unit tests do not call live external Gemini APIs unless explicitly enabled."""
    monkeypatch.setenv("GEMINI_API_KEY", "")
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


@pytest.fixture()
def test_db_engine(tmp_path):
    """Create a completely isolated SQLite test database per test."""
    db_file = tmp_path / "test_forty_patients.db"
    engine = create_db_engine(f"sqlite:///{db_file}")
    init_db(target_engine=engine)
    try:
        yield engine
    finally:
        engine.dispose()


@pytest.fixture()
def db_session(test_db_engine) -> Generator[Session, None, None]:
    TestingSessionLocal = sessionmaker(
        autocommit=False, autoflush=False, bind=test_db_engine, future=True
    )
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture()
def client(test_db_engine) -> Generator[TestClient, None, None]:
    TestingSessionLocal = sessionmaker(
        autocommit=False, autoflush=False, bind=test_db_engine, future=True
    )

    app = create_app()

    def override_get_db() -> Generator[Session, None, None]:
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as test_client:
        yield test_client

    app.dependency_overrides.clear()


@pytest.fixture()
def staff_factory(db_session: Session):
    """Create synthetic staff accounts for auth and RBAC tests."""
    counter = {"idx": 1}

    def _create(
        *,
        username: str,
        role: StaffRole = StaffRole.DOCTOR,
        password: str = "SyntheticStrongPass123!",
        account_status: AccountStatus = AccountStatus.ACTIVE,
        full_name: str | None = None,
    ) -> Staff:
        idx = counter["idx"]
        counter["idx"] += 1
        staff = Staff(
            staff_code=f"STF-T{idx:03d}",
            full_name=full_name or f"Synthetic {role.value} {idx}",
            username=username,
            email=f"{username}.synthetic@hospital.example",
            password_hash=hash_password(password),
            role=role.value,
            account_status=account_status.value,
        )
        db_session.add(staff)
        db_session.commit()
        db_session.refresh(staff)
        return staff

    return _create


@pytest.fixture()
def auth_headers_for():
    """Return Bearer Authorization headers for a given Staff ORM instance."""

    def _headers(staff: Staff) -> dict[str, str]:
        token, _ = create_access_token(
            staff_id=staff.id,
            username=staff.username,
            role=staff.role,
        )
        return {"Authorization": f"Bearer {token}"}

    return _headers


@pytest.fixture()
def admin_headers(staff_factory, auth_headers_for) -> dict[str, str]:
    admin = staff_factory(username="sysadmin_test", role=StaffRole.ADMINISTRATOR)
    return auth_headers_for(admin)
