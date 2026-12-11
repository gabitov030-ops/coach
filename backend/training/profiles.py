
from pathlib import Path
from uuid import uuid4

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    UploadFile,
    File,
)
from pydantic import BaseModel, Field
from typing import Optional

from training.database import get_connection
from training.auth import get_current_user


router = APIRouter()

# Папка, в которой будут храниться фотографии пользователей.
AVATAR_DIR = (
    Path(__file__).resolve().parent.parent
    / "uploads"
    / "avatars"
)

# Разрешённые форматы изображений.
ALLOWED_IMAGE_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}

# Максимальный размер фотографии — 5 МБ.
MAX_AVATAR_SIZE = 5 * 1024 * 1024


class ProfileData(BaseModel):
    age: Optional[int] = Field(default=None, ge=14, le=100)
    height: Optional[float] = Field(default=None, gt=0, le=250)
    weight: Optional[float] = Field(default=None, gt=0, le=500)
    sex: Optional[str] = Field(
        default=None,
        pattern="^(male|female)$"
    )
    goal: Optional[str] = Field(
        default=None,
        pattern="^(muscle_gain|weight_loss|maintenance|productivity|custom)$"
    )
    custom_goal: Optional[str] = None
    timezone: str = "Europe/Moscow"


# Создаём или обновляем профиль пользователя.
@router.post("/profile")
def create_or_update_profile(
    profile: ProfileData,
    current_user: dict = Depends(get_current_user)
):
    with get_connection() as connection:
        connection.execute(
            """
            INSERT INTO profiles (
                user_id, age, height, weight, sex, goal,
                custom_goal, timezone
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                age = excluded.age,
                height = excluded.height,
                weight = excluded.weight,
                sex = excluded.sex,
                goal = excluded.goal,
                custom_goal = excluded.custom_goal,
                timezone = excluded.timezone
            """,
            (
                current_user["id"],
                profile.age,
                profile.height,
                profile.weight,
                profile.sex,
                profile.goal,
                profile.custom_goal,
                profile.timezone
            )
        )

    return {
        "message": "Profile saved successfully",
        "profile": profile
    }


# Получаем профиль текущего пользователя.
@router.get("/profile")
def get_profile(
    current_user: dict = Depends(get_current_user)
):
    with get_connection() as connection:
        profile = connection.execute(
            "SELECT * FROM profiles WHERE user_id = ?",
            (current_user["id"],)
        ).fetchone()

    # Если профиль ещё не создан, возвращаем пустые значения.
    if profile is None:
        return {
            "age": None,
            "height": None,
            "weight": None,
            "sex": None,
            "goal": "muscle_gain",
            "custom_goal": None,
            "timezone": "Europe/Moscow",
            "avatar_url": None
        }

    return dict(profile)


# Загружаем аватар пользователя.
@router.post("/profile/avatar")
async def upload_avatar(
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user)
):
    # Проверяем формат изображения.
    if file.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Разрешены только JPG, PNG и WEBP."
        )

    # Читаем файл с небольшим запасом, чтобы проверить размер.
    image_data = await file.read(MAX_AVATAR_SIZE + 1)

    if len(image_data) > MAX_AVATAR_SIZE:
        raise HTTPException(
            status_code=400,
            detail="Размер изображения не должен превышать 5 МБ."
        )

    if not image_data:
        raise HTTPException(
            status_code=400,
            detail="Выбран пустой файл."
        )

    # Создаём папку для фотографий, если её ещё нет.
    AVATAR_DIR.mkdir(parents=True, exist_ok=True)

    # Генерируем уникальное имя файла.
    extension = ALLOWED_IMAGE_TYPES[file.content_type]
    filename = f"{current_user['id']}_{uuid4().hex}{extension}"

    # Сохраняем изображение на сервере.
    avatar_path = AVATAR_DIR / filename
    avatar_path.write_bytes(image_data)

    # Формируем адрес изображения.
    avatar_url = f"/uploads/avatars/{filename}"

    # Сохраняем адрес в профиле пользователя.
    with get_connection() as connection:
        connection.execute(
            """
            INSERT INTO profiles (user_id, avatar_url)
            VALUES (?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                avatar_url = excluded.avatar_url
            """,
            (current_user["id"], avatar_url)
        )

    return {
        "message": "Аватар успешно загружен.",
        "avatar_url": avatar_url
    }


# Удаляем аватар пользователя.
@router.delete("/profile/avatar")
def delete_avatar(
    current_user: dict = Depends(get_current_user)
):
    with get_connection() as connection:
        profile = connection.execute(
            "SELECT avatar_url FROM profiles WHERE user_id = ?",
            (current_user["id"],)
        ).fetchone()

        if profile is None or not profile["avatar_url"]:
            return {
                "message": "Аватар отсутствует.",
                "avatar_url": None
            }

        old_avatar_url = profile["avatar_url"]

        # Удаляем адрес фотографии из базы данных.
        connection.execute(
            """
            UPDATE profiles
            SET avatar_url = NULL
            WHERE user_id = ?
            """,
            (current_user["id"],)
        )

    # Удаляем файл фотографии с диска.
    old_filename = Path(old_avatar_url).name
    old_avatar_path = AVATAR_DIR / old_filename

    if old_avatar_path.is_file():
        old_avatar_path.unlink()

    return {
        "message": "Аватар удалён.",
        "avatar_url": None
    }
