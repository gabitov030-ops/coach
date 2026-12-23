# Общие фикстуры интеграционных тестов API.
# База и загрузки живут во временной папке, реальные данные не затрагиваются.

import os
import shutil
import tempfile
from pathlib import Path

TEST_ROOT = Path(tempfile.mkdtemp(prefix="coach-pytest-"))

# Эти переменные должны быть выставлены до импорта main:
# training.config читает их один раз при старте.
os.environ["COACH_ENV"] = "test"
os.environ["COACH_SECRET_KEY"] = "pytest-only-secret-key-0123456789abcdef"
os.environ["COACH_DATABASE_PATH"] = str(TEST_ROOT / "coach.db")
os.environ["COACH_UPLOADS_DIR"] = str(TEST_ROOT / "uploads")
os.environ["COACH_PUSH_CRON_SECRET"] = "pytest-push-secret"

import pytest
from fastapi.testclient import TestClient

from main import app
from training.database import get_connection


@pytest.fixture(scope="session")
def client():
    # TestClient запускает lifespan: создаёт схему и папку загрузок.
    with TestClient(app) as test_client:
        yield test_client


# Порядок важен: дочерние таблицы удаляем раньше родительских.
TABLES = [
    "workout_sets",
    "workout_session_exercises",
    "workout_sessions",
    "workout_calendar_events",
    "nutrition_meal_template_items",
    "nutrition_meal_templates",
    "nutrition_recipe_items",
    "nutrition_recipes",
    "nutrition_water_logs",
    "nutrition_entries",
    "nutrition_foods",
    "nutrition_targets",
    "body_measurements",
    "progress_photos",
    "push_notification_log",
    "push_preferences",
    "push_devices",
    "workout_exercises",
    "workout_days",
    "workout_programs",
    "profiles",
    "exercises",
    "users",
]


@pytest.fixture(autouse=True)
def clean_database(client):
    # Каждый тест начинается с пустой базы и без файлов загрузок.
    with get_connection() as connection:
        for table in TABLES:
            connection.execute(f"DELETE FROM {table}")

        connection.execute("DELETE FROM sqlite_sequence")

    from training.config import UPLOADS_DIR
    from training.progress_photos import PROGRESS_DIR

    for directory in (UPLOADS_DIR / "avatars", PROGRESS_DIR):
        if directory.is_dir():
            for path in directory.iterdir():
                if path.is_file():
                    path.unlink()

    yield


@pytest.fixture
def account(client):
    email = "pytest.coach@example.com"
    password = "StrongPass123"

    response = client.post(
        "/auth/register",
        json={
            "nickname": "pytest_user",
            "email": email,
            "password": password,
            "confirm_password": password,
        },
    )
    assert response.status_code == 200, response.text

    login_response = client.post(
        "/auth/login",
        json={"email": email, "password": password},
    )
    assert login_response.status_code == 200, login_response.text

    token = login_response.json()["access_token"]

    return {
        "email": email,
        "password": password,
        "token": token,
        "headers": {"Authorization": f"Bearer {token}"},
        "user": login_response.json()["user"],
    }


@pytest.fixture
def workout(client, account):
    # Готовая программа с днём и упражнением для тестов тренировок.
    headers = account["headers"]

    program_response = client.post(
        "/training/programs",
        json={"name": "Тестовая программа"},
        headers=headers,
    )
    assert program_response.status_code == 200, program_response.text
    program_id = program_response.json()["id"]

    day_response = client.post(
        f"/training/programs/{program_id}/days",
        json={"name": "День 1"},
        headers=headers,
    )
    assert day_response.status_code == 200, day_response.text
    day_id = day_response.json()["id"]

    exercise_response = client.post(
        f"/training/days/{day_id}/exercises",
        json={
            "name": "Жим лёжа",
            "muscle_group": "chest",
            "sets": 3,
            "reps": "8-12",
            "weight": 60,
            "rest_seconds": 90,
        },
        headers=headers,
    )
    assert exercise_response.status_code == 200, exercise_response.text

    return {
        "program_id": program_id,
        "day_id": day_id,
        "exercise_id": exercise_response.json()["id"],
    }


def pytest_sessionfinish(session, exitstatus):
    # Убираем временную базу после прогона.
    shutil.rmtree(TEST_ROOT, ignore_errors=True)
