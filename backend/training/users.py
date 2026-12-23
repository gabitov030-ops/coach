
from pathlib import Path

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, EmailStr, Field, model_validator
import sqlite3

from training.database import get_connection
from training.auth import hash_password, verify_password, create_access_token
from training.config import UPLOADS_DIR
from training.progress_photos import PROGRESS_DIR
from training.seed import seed_user_defaults

from fastapi import Depends
from training.auth import get_current_user

router = APIRouter()

# Папка с аватарами пользователей.
AVATAR_DIR = UPLOADS_DIR / "avatars"


class UserRegister(BaseModel):
    nickname: str = Field(min_length=3, max_length=24)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    confirm_password: str

    @model_validator(mode="after")
    def check_passwords(self):
        if self.password != self.confirm_password:
            raise ValueError("Passwords do not match")
        return self


@router.post("/register")
def register_user(user: UserRegister):
    hashed_password = hash_password(user.password)

    try:
        with get_connection() as connection:
            cursor = connection.execute(
                """
                INSERT INTO users (nickname, email, hashed_password)
                VALUES (?, ?, ?)
                """,
                (
                    user.nickname,
                    str(user.email).lower(),
                    hashed_password
                )
            )

            user_id = cursor.lastrowid

            # Новому пользователю сразу наполняем библиотеку
            # упражнений и продуктов.
            seed_user_defaults(connection, user_id)

    except sqlite3.IntegrityError:
        raise HTTPException(
            status_code=409,
            detail="Nickname or email already exists"
        )

    return {
        "message": "Registration successful",
        "user": {
            "id": user_id,
            "nickname": user.nickname,
            "email": str(user.email).lower()
        }
    }

class UserLogin(BaseModel):
    email: EmailStr
    password: str


@router.post("/login")
def login_user(user: UserLogin):
    with get_connection() as connection:
        account = connection.execute(
            "SELECT * FROM users WHERE email = ?",
            (str(user.email).lower(),)
        ).fetchone()

    if account is None:
        raise HTTPException(
            status_code=401,
            detail="Invalid email or password"
        )

    if not verify_password(
        user.password,
        account["hashed_password"]
    ):
        raise HTTPException(
            status_code=401,
            detail="Invalid email or password"
        )

    access_token = create_access_token(account["id"])

    return {
        "message": "Login successful",
        "access_token": access_token,
        "token_type": "bearer",
        "user": {
            "id": account["id"],
            "nickname": account["nickname"],
            "email": account["email"]
        }
    }

@router.get("/me")
def get_my_profile(current_user: dict = Depends(get_current_user)):
    return {
        "message": "Authenticated successfully",
        "user": current_user
    }


# Данные для смены пароля.
class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)
    confirm_password: str

    @model_validator(mode="after")
    def check_passwords(self):
        if self.new_password != self.confirm_password:
            raise ValueError("Passwords do not match")
        return self


# Меняем пароль текущего пользователя.
@router.patch("/password")
def change_password(
    payload: PasswordChange,
    current_user: dict = Depends(get_current_user)
):
    with get_connection() as connection:
        account = connection.execute(
            "SELECT hashed_password FROM users WHERE id = ?",
            (current_user["id"],)
        ).fetchone()

        if account is None:
            raise HTTPException(status_code=404, detail="User not found")

        if not verify_password(
            payload.current_password,
            account["hashed_password"]
        ):
            raise HTTPException(
                status_code=400,
                detail="Current password is incorrect"
            )

        if verify_password(
            payload.new_password,
            account["hashed_password"]
        ):
            raise HTTPException(
                status_code=422,
                detail="New password must be different"
            )

        connection.execute(
            "UPDATE users SET hashed_password = ? WHERE id = ?",
            (hash_password(payload.new_password), current_user["id"])
        )

    return {"message": "Пароль обновлён."}


# Данные для удаления аккаунта.
class AccountDelete(BaseModel):
    password: str


# Полностью удаляем аккаунт и все связанные данные пользователя.
@router.post("/account/delete")
def delete_account(
    payload: AccountDelete,
    current_user: dict = Depends(get_current_user)
):
    user_id = current_user["id"]

    with get_connection() as connection:
        account = connection.execute(
            "SELECT hashed_password FROM users WHERE id = ?",
            (user_id,)
        ).fetchone()

        if account is None:
            raise HTTPException(status_code=404, detail="User not found")

        if not verify_password(payload.password, account["hashed_password"]):
            raise HTTPException(
                status_code=400,
                detail="Current password is incorrect"
            )

        profile = connection.execute(
            "SELECT avatar_url FROM profiles WHERE user_id = ?",
            (user_id,)
        ).fetchone()

        avatar_url = profile["avatar_url"] if profile else None

        # Удаляем подходы и упражнения сессий.
        connection.execute(
            """
            DELETE FROM workout_sets
            WHERE session_exercise_id IN (
                SELECT id FROM workout_session_exercises
                WHERE session_id IN (
                    SELECT id FROM workout_sessions WHERE user_id = ?
                )
            )
            """,
            (user_id,)
        )

        connection.execute(
            """
            DELETE FROM workout_session_exercises
            WHERE session_id IN (
                SELECT id FROM workout_sessions WHERE user_id = ?
            )
            """,
            (user_id,)
        )

        connection.execute(
            "DELETE FROM workout_sessions WHERE user_id = ?",
            (user_id,)
        )

        # Календарь и питание создаются при инициализации базы,
        # но на всякий случай используем общие функции схемы.
        from training.schema import (
            ensure_measurement_tables,
            ensure_nutrition_tables,
            ensure_progress_photo_tables,
            ensure_push_notification_tables,
            ensure_workout_calendar_table,
        )

        # Push-устройства, настройки и журнал отправок.
        ensure_push_notification_tables(connection)
        connection.execute(
            "DELETE FROM push_notification_log WHERE user_id = ?",
            (user_id,)
        )
        connection.execute(
            "DELETE FROM push_preferences WHERE user_id = ?",
            (user_id,)
        )
        connection.execute(
            "DELETE FROM push_devices WHERE user_id = ?",
            (user_id,)
        )

        # Фото прогресса: запоминаем имена файлов, чтобы удалить их с диска.
        ensure_progress_photo_tables(connection)
        progress_photo_files = [
            row["file_name"]
            for row in connection.execute(
                "SELECT file_name FROM progress_photos WHERE user_id = ?",
                (user_id,),
            ).fetchall()
        ]
        connection.execute(
            "DELETE FROM progress_photos WHERE user_id = ?",
            (user_id,)
        )

        ensure_measurement_tables(connection)
        connection.execute(
            "DELETE FROM body_measurements WHERE user_id = ?",
            (user_id,)
        )

        ensure_workout_calendar_table(connection)
        connection.execute(
            "DELETE FROM workout_calendar_events WHERE user_id = ?",
            (user_id,)
        )

        ensure_nutrition_tables(connection)
        connection.execute(
            """
            DELETE FROM nutrition_meal_template_items
            WHERE template_id IN (
                SELECT id FROM nutrition_meal_templates WHERE user_id = ?
            )
            """,
            (user_id,)
        )
        connection.execute(
            "DELETE FROM nutrition_meal_templates WHERE user_id = ?",
            (user_id,)
        )
        connection.execute(
            """
            DELETE FROM nutrition_recipe_items
            WHERE recipe_id IN (
                SELECT id FROM nutrition_recipes WHERE user_id = ?
            )
            """,
            (user_id,)
        )
        connection.execute(
            "DELETE FROM nutrition_recipes WHERE user_id = ?",
            (user_id,)
        )
        connection.execute(
            "DELETE FROM nutrition_water_logs WHERE user_id = ?",
            (user_id,)
        )
        connection.execute(
            "DELETE FROM nutrition_entries WHERE user_id = ?",
            (user_id,)
        )
        connection.execute(
            "DELETE FROM nutrition_foods WHERE user_id = ?",
            (user_id,)
        )
        connection.execute(
            "DELETE FROM nutrition_targets WHERE user_id = ?",
            (user_id,)
        )

        # Программы, дни и упражнения.
        connection.execute(
            """
            DELETE FROM workout_exercises
            WHERE day_id IN (
                SELECT workout_days.id
                FROM workout_days
                JOIN workout_programs
                    ON workout_programs.id = workout_days.program_id
                WHERE workout_programs.user_id = ?
            )
            """,
            (user_id,)
        )
        connection.execute(
            """
            DELETE FROM workout_days
            WHERE program_id IN (
                SELECT id FROM workout_programs WHERE user_id = ?
            )
            """,
            (user_id,)
        )
        connection.execute(
            "DELETE FROM workout_programs WHERE user_id = ?",
            (user_id,)
        )

        connection.execute(
            "DELETE FROM profiles WHERE user_id = ?",
            (user_id,)
        )
        connection.execute(
            "DELETE FROM exercises WHERE user_id = ?",
            (user_id,)
        )
        connection.execute(
            "DELETE FROM users WHERE id = ?",
            (user_id,)
        )

    # Удаляем файл аватара с диска.
    if avatar_url:
        avatar_path = AVATAR_DIR / Path(avatar_url).name
        if avatar_path.is_file():
            avatar_path.unlink()

    # Удаляем файлы фото прогресса с диска.
    for file_name in progress_photo_files:
        photo_path = PROGRESS_DIR / Path(file_name).name
        if photo_path.is_file():
            photo_path.unlink()

    return {"message": "Аккаунт удалён."}
