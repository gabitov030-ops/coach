# Фото прогресса: приватная галерея пользователя по датам.
# Файлы лежат вне публичной раздачи /uploads и отдаются только владельцу.

from datetime import date, timedelta
from pathlib import Path
from typing import Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from training.auth import get_current_user
from training.config import UPLOADS_DIR
from training.database import get_connection

router = APIRouter()

# Папка с фотографиями прогресса. Лежит рядом с uploads, но вне её:
# статика /uploads не должна отдавать приватные фото.
PROGRESS_DIR = UPLOADS_DIR.parent / "progress_photos"

# Разрешённые форматы изображений.
ALLOWED_IMAGE_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}

# Максимальный размер одного фото — 10 МБ.
MAX_PHOTO_SIZE = 10 * 1024 * 1024

# Допустимые ракурсы фото.
POSES = ("front", "side", "back", "other")


def validate_taken_date(value: str) -> str:
    try:
        parsed = date.fromisoformat(value)
    except (TypeError, ValueError) as error:
        raise ValueError("Дата должна быть в формате ГГГГ-ММ-ДД") from error

    if parsed.year < 2000:
        raise ValueError("Слишком давняя дата")

    # Один день запаса: у пользователя может отличаться часовой пояс.
    if parsed > date.today() + timedelta(days=1):
        raise ValueError("Дата фото не может быть в будущем")

    return parsed.isoformat()


def validate_pose(value: str) -> str:
    if value not in POSES:
        raise ValueError("Недопустимый ракурс фото")

    return value


def serialize_photo(row) -> dict:
    return {
        "id": row["id"],
        "taken_date": row["taken_date"],
        "pose": row["pose"],
        "note": row["note"],
        "image_url": f"/users/progress-photos/{row['id']}/image",
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def get_photo_or_404(connection, user_id: int, photo_id: int) -> dict:
    row = connection.execute(
        """
        SELECT * FROM progress_photos
        WHERE id = ? AND user_id = ?
        """,
        (photo_id, user_id),
    ).fetchone()

    if row is None:
        raise HTTPException(status_code=404, detail="Фото не найдено.")

    return dict(row)


# Список фото пользователя: новые сверху. Можно отфильтровать по ракурсу.
@router.get("/progress-photos")
def list_progress_photos(
    pose: Optional[str] = Query(default=None),
    current_user: dict = Depends(get_current_user),
):
    conditions = ["user_id = ?"]
    params: list = [current_user["id"]]

    if pose is not None:
        if pose not in POSES:
            raise HTTPException(
                status_code=422,
                detail="Недопустимый ракурс фото.",
            )

        conditions.append("pose = ?")
        params.append(pose)

    with get_connection() as connection:
        rows = connection.execute(
            f"""
            SELECT * FROM progress_photos
            WHERE {' AND '.join(conditions)}
            ORDER BY taken_date DESC, id DESC
            """,
            params,
        ).fetchall()

    return [serialize_photo(row) for row in rows]


# Загружаем новое фото прогресса.
@router.post("/progress-photos")
async def upload_progress_photo(
    file: UploadFile = File(...),
    taken_date: str = Form(...),
    pose: str = Form("front"),
    note: str = Form(""),
    current_user: dict = Depends(get_current_user),
):
    if file.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Разрешены только JPG, PNG и WEBP.",
        )

    try:
        taken_date = validate_taken_date(taken_date)
        pose = validate_pose(pose)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error

    note = note.strip()

    if len(note) > 300:
        raise HTTPException(
            status_code=422,
            detail="Заметка не должна превышать 300 символов.",
        )

    # Читаем файл с небольшим запасом, чтобы проверить размер.
    image_data = await file.read(MAX_PHOTO_SIZE + 1)

    if len(image_data) > MAX_PHOTO_SIZE:
        raise HTTPException(
            status_code=400,
            detail="Размер фото не должен превышать 10 МБ.",
        )

    if not image_data:
        raise HTTPException(status_code=400, detail="Выбран пустой файл.")

    PROGRESS_DIR.mkdir(parents=True, exist_ok=True)

    extension = ALLOWED_IMAGE_TYPES[file.content_type]
    filename = f"{current_user['id']}_{uuid4().hex}{extension}"
    photo_path = PROGRESS_DIR / filename
    photo_path.write_bytes(image_data)

    try:
        with get_connection() as connection:
            cursor = connection.execute(
                """
                INSERT INTO progress_photos (
                    user_id, taken_date, pose, note, file_name, mime_type
                )
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    current_user["id"],
                    taken_date,
                    pose,
                    note,
                    filename,
                    file.content_type,
                ),
            )

            row = connection.execute(
                "SELECT * FROM progress_photos WHERE id = ?",
                (cursor.lastrowid,),
            ).fetchone()
    except Exception:
        # Если запись в базу не удалась, не оставляем файл на диске.
        photo_path.unlink(missing_ok=True)
        raise

    return serialize_photo(row)


# Меняем дату, ракурс или заметку фото.
class ProgressPhotoUpdate(BaseModel):
    taken_date: Optional[str] = None
    pose: Optional[str] = None
    note: Optional[str] = Field(default=None, max_length=300)


@router.patch("/progress-photos/{photo_id}")
def update_progress_photo(
    photo_id: int,
    payload: ProgressPhotoUpdate,
    current_user: dict = Depends(get_current_user),
):
    user_id = current_user["id"]
    changes = payload.model_dump(exclude_unset=True)

    with get_connection() as connection:
        current = get_photo_or_404(connection, user_id, photo_id)

        if "taken_date" in changes:
            if changes["taken_date"] is None:
                raise HTTPException(
                    status_code=422,
                    detail="Дата фото обязательна.",
                )

            try:
                changes["taken_date"] = validate_taken_date(
                    changes["taken_date"]
                )
            except ValueError as error:
                raise HTTPException(
                    status_code=422,
                    detail=str(error),
                ) from error

        if "pose" in changes:
            if changes["pose"] is None:
                raise HTTPException(
                    status_code=422,
                    detail="Ракурс фото обязателен.",
                )

            try:
                changes["pose"] = validate_pose(changes["pose"])
            except ValueError as error:
                raise HTTPException(
                    status_code=422,
                    detail=str(error),
                ) from error

        if "note" in changes:
            changes["note"] = (changes["note"] or "").strip()

        if not changes:
            return serialize_photo(current)

        assignments = ", ".join(f"{field} = ?" for field in changes)
        values = [changes[field] for field in changes]

        connection.execute(
            f"""
            UPDATE progress_photos
            SET {assignments}, updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND user_id = ?
            """,
            [*values, photo_id, user_id],
        )

        updated = connection.execute(
            """
            SELECT * FROM progress_photos
            WHERE id = ? AND user_id = ?
            """,
            (photo_id, user_id),
        ).fetchone()

    return serialize_photo(updated)


# Удаляем фото и его файл с диска.
@router.delete("/progress-photos/{photo_id}")
def delete_progress_photo(
    photo_id: int,
    current_user: dict = Depends(get_current_user),
):
    with get_connection() as connection:
        photo = get_photo_or_404(connection, current_user["id"], photo_id)

        connection.execute(
            "DELETE FROM progress_photos WHERE id = ? AND user_id = ?",
            (photo_id, current_user["id"]),
        )

    photo_path = PROGRESS_DIR / Path(photo["file_name"]).name

    if photo_path.is_file():
        photo_path.unlink()

    return {"message": "Фото удалено."}


# Отдаём файл фото только владельцу: без токена изображение не получить.
@router.get("/progress-photos/{photo_id}/image")
def get_progress_photo_image(
    photo_id: int,
    current_user: dict = Depends(get_current_user),
):
    with get_connection() as connection:
        photo = get_photo_or_404(connection, current_user["id"], photo_id)

    photo_path = PROGRESS_DIR / Path(photo["file_name"]).name

    if not photo_path.is_file():
        raise HTTPException(status_code=404, detail="Файл фото не найден.")

    return FileResponse(
        photo_path,
        media_type=photo["mime_type"],
        headers={"Cache-Control": "private, max-age=3600"},
    )
