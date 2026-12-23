# Единая точка чтения настроек backend из переменных окружения.
# Значения читаются один раз при импорте, поэтому модуль должен
# загружаться до остальных частей приложения.

import os
from pathlib import Path

from dotenv import load_dotenv

# Корень backend: здесь лежат main.py, .env и база по умолчанию.
BASE_DIR = Path(__file__).resolve().parent.parent

# Уже заданные переменные окружения не перетираем:
# так тесты и CI могут подставить собственные значения.
load_dotenv(BASE_DIR / ".env", override=False)


def _env_path(name: str, default: Path) -> Path:
    value = os.getenv(name)

    if not value:
        return default

    path = Path(value).expanduser()

    return path if path.is_absolute() else BASE_DIR / path


def _env_int(name: str, default: int) -> int:
    raw_value = os.getenv(name)

    if raw_value is None or not raw_value.strip():
        return default

    try:
        return int(raw_value)
    except ValueError as error:
        raise RuntimeError(f"{name} должен быть целым числом") from error


ENVIRONMENT = os.getenv("COACH_ENV", "development").strip().lower()

SECRET_KEY = os.getenv("COACH_SECRET_KEY", "").strip()

if not SECRET_KEY:
    raise RuntimeError(
        "COACH_SECRET_KEY не настроен. "
        "Укажи ключ в backend/.env или в переменной окружения."
    )

if ENVIRONMENT == "production" and SECRET_KEY in {
    "change-me",
    "changeme",
    "secret",
}:
    raise RuntimeError(
        "COACH_SECRET_KEY содержит небезопасное значение. "
        "Сгенерируй новый ключ для production."
    )

ACCESS_TOKEN_EXPIRE_MINUTES = _env_int(
    "COACH_ACCESS_TOKEN_EXPIRE_MINUTES",
    20160,
)

DATABASE_PATH = _env_path("COACH_DATABASE_PATH", BASE_DIR / "coach.db")

UPLOADS_DIR = _env_path("COACH_UPLOADS_DIR", BASE_DIR / "uploads")

# Секрет для запуска рассылки push-напоминаний по расписанию (cron).
# Если пустой — эндпоинт /notifications/run отключён.
PUSH_CRON_SECRET = os.getenv("COACH_PUSH_CRON_SECRET", "").strip()

# Адрес Expo Push API. Можно подменить в тестах или приватном прокси.
EXPO_PUSH_API_URL = os.getenv(
    "COACH_EXPO_PUSH_URL",
    "https://exp.host/--/api/v2/push/send",
).strip()

CORS_ORIGINS = [
    origin.strip().rstrip("/")
    for origin in os.getenv(
        "COACH_CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:8081,http://127.0.0.1:8081",
    ).split(",")
    if origin.strip()
]
