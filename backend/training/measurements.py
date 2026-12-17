# Вес и замеры тела: дневник показателей пользователя.
# Один замер в день: дата уникальна внутри аккаунта.

import sqlite3
from datetime import date, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, model_validator

from training.auth import get_current_user
from training.database import get_connection

router = APIRouter()

# Поля с числами: хотя бы одно должно быть заполнено в замере.
MEASUREMENT_FIELDS = (
    "weight",
    "chest",
    "waist",
    "hips",
    "neck",
    "arm",
    "thigh",
)

# Поля, которые можно менять через PATCH.
UPDATABLE_FIELDS = ("measured_date", "note", *MEASUREMENT_FIELDS)


def validate_measured_date(value: str) -> str:
    try:
        parsed = date.fromisoformat(value)
    except (TypeError, ValueError) as error:
        raise ValueError("Дата должна быть в формате ГГГГ-ММ-ДД") from error

    if parsed.year < 2000:
        raise ValueError("Слишком давняя дата")

    # Один день запаса: у пользователя может отличаться часовой пояс.
    if parsed > date.today() + timedelta(days=1):
        raise ValueError("Дата замера не может быть в будущем")

    return parsed.isoformat()


class MeasurementPayload(BaseModel):
    measured_date: str
    weight: Optional[float] = Field(default=None, ge=20, le=400)
    chest: Optional[float] = Field(default=None, ge=30, le=250)
    waist: Optional[float] = Field(default=None, ge=30, le=250)
    hips: Optional[float] = Field(default=None, ge=30, le=250)
    neck: Optional[float] = Field(default=None, ge=15, le=100)
    arm: Optional[float] = Field(default=None, ge=10, le=100)
    thigh: Optional[float] = Field(default=None, ge=20, le=150)
    note: str = Field(default="", max_length=200)

    @model_validator(mode="after")
    def validate_payload(self):
        self.measured_date = validate_measured_date(self.measured_date)
        self.note = self.note.strip()

        if all(getattr(self, field) is None for field in MEASUREMENT_FIELDS):
            raise ValueError("Укажи хотя бы один показатель: вес или обхват")

        return self


class MeasurementUpdate(BaseModel):
    measured_date: Optional[str] = None
    weight: Optional[float] = Field(default=None, ge=20, le=400)
    chest: Optional[float] = Field(default=None, ge=30, le=250)
    waist: Optional[float] = Field(default=None, ge=30, le=250)
    hips: Optional[float] = Field(default=None, ge=30, le=250)
    neck: Optional[float] = Field(default=None, ge=15, le=100)
    arm: Optional[float] = Field(default=None, ge=10, le=100)
    thigh: Optional[float] = Field(default=None, ge=20, le=150)
    note: Optional[str] = Field(default=None, max_length=200)


# Профиль хранит текущий вес: держим его на уровне последнего замера.
def sync_profile_weight(connection, user_id: int) -> None:
    latest = connection.execute(
        """
        SELECT weight
        FROM body_measurements
        WHERE user_id = ? AND weight IS NOT NULL
        ORDER BY measured_date DESC, id DESC
        LIMIT 1
        """,
        (user_id,),
    ).fetchone()

    if latest is None:
        return

    connection.execute(
        """
        INSERT INTO profiles (user_id, weight)
        VALUES (?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
            weight = excluded.weight
        """,
        (user_id, latest["weight"]),
    )


def get_measurement_or_404(
    connection,
    user_id: int,
    measurement_id: int,
) -> dict:
    row = connection.execute(
        """
        SELECT * FROM body_measurements
        WHERE id = ? AND user_id = ?
        """,
        (measurement_id, user_id),
    ).fetchone()

    if row is None:
        raise HTTPException(status_code=404, detail="Замер не найден.")

    return dict(row)


# Список замеров: новые сверху. Можно ограничить период датами.
@router.get("/measurements")
def list_measurements(
    date_from: Optional[str] = Query(default=None),
    date_to: Optional[str] = Query(default=None),
    current_user: dict = Depends(get_current_user),
):
    conditions = ["user_id = ?"]
    params: list = [current_user["id"]]

    for value, operator in ((date_from, ">="), (date_to, "<=")):
        if value is None:
            continue

        try:
            parsed = date.fromisoformat(value).isoformat()
        except ValueError as error:
            raise HTTPException(
                status_code=422,
                detail="Дата должна быть в формате ГГГГ-ММ-ДД.",
            ) from error

        conditions.append(f"measured_date {operator} ?")
        params.append(parsed)

    with get_connection() as connection:
        rows = connection.execute(
            f"""
            SELECT * FROM body_measurements
            WHERE {' AND '.join(conditions)}
            ORDER BY measured_date DESC, id DESC
            """,
            params,
        ).fetchall()

    return [dict(row) for row in rows]


# Добавляем замер на дату.
@router.post("/measurements")
def create_measurement(
    payload: MeasurementPayload,
    current_user: dict = Depends(get_current_user),
):
    user_id = current_user["id"]

    with get_connection() as connection:
        try:
            cursor = connection.execute(
                """
                INSERT INTO body_measurements (
                    user_id, measured_date, weight, chest, waist, hips,
                    neck, arm, thigh, note
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    payload.measured_date,
                    payload.weight,
                    payload.chest,
                    payload.waist,
                    payload.hips,
                    payload.neck,
                    payload.arm,
                    payload.thigh,
                    payload.note,
                ),
            )
        except sqlite3.IntegrityError as error:
            raise HTTPException(
                status_code=409,
                detail="Замер на эту дату уже есть.",
            ) from error

        sync_profile_weight(connection, user_id)

        created = connection.execute(
            "SELECT * FROM body_measurements WHERE id = ?",
            (cursor.lastrowid,),
        ).fetchone()

        return dict(created)


# Меняем замер: можно передать только изменившиеся поля.
@router.patch("/measurements/{measurement_id}")
def update_measurement(
    measurement_id: int,
    payload: MeasurementUpdate,
    current_user: dict = Depends(get_current_user),
):
    user_id = current_user["id"]

    with get_connection() as connection:
        current = get_measurement_or_404(
            connection, user_id, measurement_id
        )

        changes = {
            key: value
            for key, value in payload.model_dump(exclude_unset=True).items()
            if key in UPDATABLE_FIELDS
        }

        if "measured_date" in changes:
            if changes["measured_date"] is None:
                raise HTTPException(
                    status_code=422,
                    detail="Дата замера обязательна.",
                )

            try:
                changes["measured_date"] = validate_measured_date(
                    changes["measured_date"]
                )
            except ValueError as error:
                raise HTTPException(
                    status_code=422,
                    detail=str(error),
                ) from error

        if "note" in changes:
            changes["note"] = (changes["note"] or "").strip()

        merged = {**current, **changes}

        if all(merged[field] is None for field in MEASUREMENT_FIELDS):
            raise HTTPException(
                status_code=422,
                detail="Должен остаться хотя бы один показатель.",
            )

        if not changes:
            return current

        assignments = ", ".join(f"{field} = ?" for field in changes)
        values = [changes[field] for field in changes]

        try:
            connection.execute(
                f"""
                UPDATE body_measurements
                SET {assignments}, updated_at = CURRENT_TIMESTAMP
                WHERE id = ? AND user_id = ?
                """,
                [*values, measurement_id, user_id],
            )
        except sqlite3.IntegrityError as error:
            raise HTTPException(
                status_code=409,
                detail="Замер на эту дату уже есть.",
            ) from error

        sync_profile_weight(connection, user_id)

        updated = connection.execute(
            """
            SELECT * FROM body_measurements
            WHERE id = ? AND user_id = ?
            """,
            (measurement_id, user_id),
        ).fetchone()

        return dict(updated)


# Удаляем замер.
@router.delete("/measurements/{measurement_id}")
def delete_measurement(
    measurement_id: int,
    current_user: dict = Depends(get_current_user),
):
    user_id = current_user["id"]

    with get_connection() as connection:
        deleted = connection.execute(
            """
            DELETE FROM body_measurements
            WHERE id = ? AND user_id = ?
            """,
            (measurement_id, user_id),
        )

        if deleted.rowcount == 0:
            raise HTTPException(status_code=404, detail="Замер не найден.")

        sync_profile_weight(connection, user_id)

    return {"message": "Замер удалён."}
