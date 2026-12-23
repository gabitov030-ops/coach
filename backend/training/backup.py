# Экспорт и импорт данных Coach.
#
# Бэкап — это ZIP-архив с версионированным JSON-манифестом
# (профиль, программы, история тренировок, календарь, замеры, питание,
# настройки) и файлами: аватаром и приватными фото прогресса.
# Импорт поддерживает два режима: merge (добавить к текущим данным)
# и replace (заменить данные аккаунта). Логин, email и пароль не меняются.

import csv
import io
import json
import zipfile
from datetime import date, datetime, timezone
from pathlib import Path, PurePosixPath
from typing import Literal
from uuid import uuid4

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    UploadFile,
)
from fastapi.responses import Response
from pydantic import BaseModel, Field, ValidationError, model_validator

from training.auth import get_current_user
from training.database import get_connection
from training.measurements import sync_profile_weight, validate_measured_date
from training.notifications import get_preferences_for_backup
from training.profiles import (
    ALLOWED_IMAGE_TYPES as AVATAR_IMAGE_TYPES,
    AVATAR_DIR,
    ProfileData,
)
from training.progress_photos import (
    ALLOWED_IMAGE_TYPES as PHOTO_IMAGE_TYPES,
    MAX_PHOTO_SIZE,
    POSES,
    PROGRESS_DIR,
    validate_pose,
    validate_taken_date,
)
from training.schema import ensure_optional_tables
from training.nutrition import normalize_barcode

router = APIRouter()

# Формат и версия манифеста бэкапа.
BACKUP_FORMAT = "coach-backup"
BACKUP_VERSION = 1
MANIFEST_NAME = "coach-backup.json"

# Максимальный размер исходного ZIP-архива — 256 МБ.
MAX_ARCHIVE_SIZE = 256 * 1024 * 1024

# Максимальный размер JSON-манифеста внутри архива — 20 МБ.
MAX_MANIFEST_SIZE = 20 * 1024 * 1024

# Максимальный суммарный размер файлов, которые читаем из архива.
MAX_UNPACKED_FILES_SIZE = 512 * 1024 * 1024

# Максимальный размер аватара в бэкапе — 5 МБ (как при загрузке).
MAX_AVATAR_SIZE = 5 * 1024 * 1024

# Приёмы пищи дневника питания.
NUTRITION_MEALS = ("breakfast", "lunch", "dinner", "snack")

# Допустимые расширения файлов по MIME-типу.
IMAGE_EXTENSIONS = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}

# Обратное соответствие расширения и MIME-типа для экспорта аватара.
EXTENSION_MIME_TYPES = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
}

# Режимы импорта.
IMPORT_MODES = ("merge", "replace")


# ============================================
# МОДЕЛИ МАНИФЕСТА БЭКАПА
# ============================================


class BackupAccount(BaseModel):
    nickname: str | None = None
    email: str | None = None
    created_at: str | None = None


class BackupProfile(BaseModel):
    age: int | None = None
    height: float | None = None
    weight: float | None = None
    sex: str | None = None
    goal: str | None = None
    custom_goal: str | None = None
    timezone: str = "Europe/Moscow"
    weekly_workout_goal: int = 3
    # Путь к файлу аватара внутри ZIP-архива.
    avatar: str | None = None
    avatar_mime: str | None = None


class BackupExercise(BaseModel):
    id: int
    name: str = Field(min_length=1, max_length=120)
    muscle_group: str = Field(min_length=1, max_length=30)
    equipment: str = Field(default="other", max_length=50)


class BackupProgramExercise(BaseModel):
    id: int
    exercise_id: int | None = None
    name: str = Field(min_length=1, max_length=120)
    muscle_group: str = Field(default="other", max_length=30)
    sets: int = Field(default=3, ge=1, le=20)
    reps: str = Field(default="8-12", max_length=20)
    weight: float | None = Field(default=None, ge=0)
    rest_seconds: int = Field(default=120, ge=0, le=600)
    exercise_order: int = Field(default=1, ge=1)


class BackupProgramDay(BaseModel):
    id: int
    name: str = Field(min_length=1, max_length=100)
    day_order: int = Field(default=1, ge=1)
    exercises: list[BackupProgramExercise] = Field(default_factory=list)


class BackupProgram(BaseModel):
    id: int
    name: str = Field(min_length=1, max_length=100)
    description: str | None = None
    created_at: str | None = Field(default=None, max_length=64)
    days: list[BackupProgramDay] = Field(default_factory=list)


class BackupSet(BaseModel):
    set_number: int = Field(ge=1)
    weight: float | None = Field(default=None, ge=0)
    reps: int | None = Field(default=None, ge=0)
    is_completed: int = Field(default=0, ge=0, le=1)


class BackupSessionExercise(BaseModel):
    id: int
    workout_exercise_id: int | None = None
    name: str = Field(min_length=1, max_length=120)
    muscle_group: str = Field(default="other", max_length=30)
    exercise_order: int = Field(default=1, ge=1)
    planned_sets: int = Field(default=3, ge=1, le=20)
    planned_reps: str = Field(default="8-12", max_length=20)
    planned_weight: float | None = Field(default=None, ge=0)
    rest_seconds: int | None = Field(default=120, ge=0, le=600)
    sets: list[BackupSet] = Field(default_factory=list)


class BackupSession(BaseModel):
    id: int
    program_id: int
    day_id: int
    started_at: str | None = Field(default=None, max_length=64)
    finished_at: str | None = Field(default=None, max_length=64)
    status: Literal["active", "completed"] = "completed"
    exercises: list[BackupSessionExercise] = Field(default_factory=list)


class BackupCalendarEvent(BaseModel):
    program_id: int
    day_id: int
    scheduled_date: str
    note: str = Field(default="", max_length=300)
    created_at: str | None = Field(default=None, max_length=64)


class BackupMeasurement(BaseModel):
    measured_date: str
    weight: float | None = Field(default=None, ge=20, le=400)
    chest: float | None = Field(default=None, ge=30, le=250)
    waist: float | None = Field(default=None, ge=30, le=250)
    hips: float | None = Field(default=None, ge=30, le=250)
    neck: float | None = Field(default=None, ge=15, le=100)
    arm: float | None = Field(default=None, ge=10, le=100)
    thigh: float | None = Field(default=None, ge=20, le=150)
    note: str = Field(default="", max_length=200)


class BackupFood(BaseModel):
    id: int
    name: str = Field(min_length=1, max_length=120)
    calories: float = Field(default=0, ge=0, le=10000)
    protein: float = Field(default=0, ge=0, le=10000)
    fat: float = Field(default=0, ge=0, le=10000)
    carbs: float = Field(default=0, ge=0, le=10000)
    barcode: str | None = Field(default=None, max_length=20)


class BackupTargets(BaseModel):
    calories: float = Field(gt=0, le=10000)
    protein: float = Field(gt=0, le=10000)
    fat: float = Field(gt=0, le=10000)
    carbs: float = Field(gt=0, le=10000)
    water_goal_ml: float | None = Field(default=None, gt=0, le=10000)


class BackupEntry(BaseModel):
    food_id: int | None = None
    recipe_id: int | None = None
    entry_date: str
    meal_type: str
    food_name: str = Field(min_length=1, max_length=120)
    amount_g: float = Field(gt=0, le=10000)
    calories: float = Field(default=0, ge=0, le=10000)
    protein: float = Field(default=0, ge=0, le=10000)
    fat: float = Field(default=0, ge=0, le=10000)
    carbs: float = Field(default=0, ge=0, le=10000)


class BackupRecipeItem(BaseModel):
    food_id: int | None = None
    name: str = Field(min_length=1, max_length=120)
    calories: float = Field(default=0, ge=0, le=10000)
    protein: float = Field(default=0, ge=0, le=10000)
    fat: float = Field(default=0, ge=0, le=10000)
    carbs: float = Field(default=0, ge=0, le=10000)
    amount_g: float = Field(gt=0, le=10000)


class BackupRecipe(BaseModel):
    id: int
    name: str = Field(min_length=1, max_length=120)
    servings: float = Field(default=1, gt=0, le=100)
    cooked_weight_g: float | None = Field(default=None, ge=1, le=10000)
    items: list[BackupRecipeItem] = Field(default_factory=list)
    created_at: str | None = Field(default=None, max_length=64)
    updated_at: str | None = Field(default=None, max_length=64)


class BackupWaterLog(BaseModel):
    entry_date: str
    amount_ml: int = Field(ge=1, le=5000)
    created_at: str | None = Field(default=None, max_length=64)


class BackupMealTemplateItem(BaseModel):
    food_id: int | None = None
    recipe_id: int | None = None
    name: str = Field(min_length=1, max_length=120)
    calories: float = Field(default=0, ge=0, le=10000)
    protein: float = Field(default=0, ge=0, le=10000)
    fat: float = Field(default=0, ge=0, le=10000)
    carbs: float = Field(default=0, ge=0, le=10000)
    amount_g: float = Field(gt=0, le=10000)


class BackupMealTemplate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    meal_type: str
    items: list[BackupMealTemplateItem] = Field(default_factory=list)
    created_at: str | None = Field(default=None, max_length=64)
    updated_at: str | None = Field(default=None, max_length=64)


class BackupNutrition(BaseModel):
    foods: list[BackupFood] = Field(default_factory=list)
    targets: BackupTargets | None = None
    entries: list[BackupEntry] = Field(default_factory=list)
    recipes: list[BackupRecipe] = Field(default_factory=list)
    water_logs: list[BackupWaterLog] = Field(default_factory=list)
    meal_templates: list[BackupMealTemplate] = Field(default_factory=list)


class BackupPhoto(BaseModel):
    taken_date: str
    pose: str = "front"
    note: str = Field(default="", max_length=300)
    # Путь к файлу фото внутри ZIP-архива.
    file: str
    mime_type: str = "image/jpeg"
    created_at: str | None = Field(default=None, max_length=64)


# Настройки push-напоминаний. Токены устройств в бэкап не попадают:
# они привязаны к конкретному телефону и перепривязываются при входе.
class BackupNotifications(BaseModel):
    workouts_enabled: bool = False
    water_enabled: bool = False
    meals_enabled: bool = False
    workout_reminder_hour: int = Field(default=9, ge=0, le=23)
    water_start_hour: int = Field(default=10, ge=0, le=23)
    water_end_hour: int = Field(default=20, ge=0, le=23)
    water_interval_hours: int = Field(default=2, ge=1, le=8)
    breakfast_hour: int = Field(default=9, ge=0, le=23)
    lunch_hour: int = Field(default=13, ge=0, le=23)
    dinner_hour: int = Field(default=19, ge=0, le=23)

    @model_validator(mode="after")
    def check_hours(self):
        if self.water_start_hour > self.water_end_hour:
            raise ValueError(
                "Время начала напоминаний о воде должно быть раньше окончания"
            )
        return self


class BackupDocument(BaseModel):
    format: str
    version: int
    exported_at: str | None = None
    account: BackupAccount | None = None
    profile: BackupProfile | None = None
    exercises: list[BackupExercise] = Field(default_factory=list)
    programs: list[BackupProgram] = Field(default_factory=list)
    sessions: list[BackupSession] = Field(default_factory=list)
    calendar_events: list[BackupCalendarEvent] = Field(default_factory=list)
    measurements: list[BackupMeasurement] = Field(default_factory=list)
    nutrition: BackupNutrition = Field(default_factory=BackupNutrition)
    progress_photos: list[BackupPhoto] = Field(default_factory=list)
    notifications: BackupNotifications | None = None


# ============================================
# ЭКСПОРТ
# ============================================


def _rows(connection, query: str, params: tuple = ()) -> list[dict]:
    return [dict(row) for row in connection.execute(query, params).fetchall()]


def _avatar_mime_type(file_name: str) -> str:
    extension = Path(file_name).suffix.lower()
    return EXTENSION_MIME_TYPES.get(extension, "image/jpeg")


def build_backup_document(connection, user_id: int) -> dict:
    # Данные аккаунта: нужны только для информации, при импорте не меняются.
    account_row = connection.execute(
        "SELECT nickname, email, created_at FROM users WHERE id = ?",
        (user_id,),
    ).fetchone()

    if account_row is None:
        raise HTTPException(status_code=404, detail="User not found")

    account = dict(account_row)

    # Профиль и путь к файлу аватара в архиве.
    profile_row = connection.execute(
        "SELECT * FROM profiles WHERE user_id = ?",
        (user_id,),
    ).fetchone()

    profile = None
    if profile_row is not None:
        profile_data = dict(profile_row)
        avatar_url = profile_data.pop("avatar_url", None)
        profile_data.pop("id", None)
        profile_data.pop("user_id", None)

        # Подставляем значения по умолчанию для старых записей.
        profile_data["timezone"] = profile_data.get("timezone") or "Europe/Moscow"
        profile_data["weekly_workout_goal"] = (
            profile_data.get("weekly_workout_goal") or 3
        )

        avatar_path_in_zip = None
        avatar_mime = None
        if avatar_url:
            avatar_path = AVATAR_DIR / Path(avatar_url).name
            if avatar_path.is_file():
                avatar_path_in_zip = f"avatar/{avatar_path.name}"
                avatar_mime = _avatar_mime_type(avatar_path.name)

        profile = {
            **profile_data,
            "avatar": avatar_path_in_zip,
            "avatar_mime": avatar_mime,
        }

    exercises = _rows(
        connection,
        """
        SELECT id, name, muscle_group, equipment
        FROM exercises
        WHERE user_id = ?
        ORDER BY id
        """,
        (user_id,),
    )

    # Программы с днями и упражнениями.
    program_rows = _rows(
        connection,
        """
        SELECT id, name, description, created_at
        FROM workout_programs
        WHERE user_id = ?
        ORDER BY id
        """,
        (user_id,),
    )

    programs = []
    for program in program_rows:
        days = _rows(
            connection,
            """
            SELECT id, name, day_order
            FROM workout_days
            WHERE program_id = ?
            ORDER BY day_order, id
            """,
            (program["id"],),
        )

        for day in days:
            day["exercises"] = _rows(
                connection,
                """
                SELECT
                    id, exercise_id, name, muscle_group, sets, reps,
                    weight, rest_seconds, exercise_order
                FROM workout_exercises
                WHERE day_id = ?
                ORDER BY exercise_order, id
                """,
                (day["id"],),
            )

        program["days"] = days
        programs.append(program)

    # История тренировок с упражнениями и подходами.
    session_rows = _rows(
        connection,
        """
        SELECT id, program_id, day_id, started_at, finished_at, status
        FROM workout_sessions
        WHERE user_id = ?
        ORDER BY started_at, id
        """,
        (user_id,),
    )

    sessions = []
    for session in session_rows:
        session_exercises = _rows(
            connection,
            """
            SELECT
                id, workout_exercise_id, name, muscle_group, exercise_order,
                planned_sets, planned_reps, planned_weight, rest_seconds
            FROM workout_session_exercises
            WHERE session_id = ?
            ORDER BY exercise_order, id
            """,
            (session["id"],),
        )

        for session_exercise in session_exercises:
            session_exercise["sets"] = _rows(
                connection,
                """
                SELECT set_number, weight, reps, is_completed
                FROM workout_sets
                WHERE session_exercise_id = ?
                ORDER BY set_number, id
                """,
                (session_exercise["id"],),
            )

        session["exercises"] = session_exercises
        sessions.append(session)

    calendar_events = _rows(
        connection,
        """
        SELECT program_id, day_id, scheduled_date, note, created_at
        FROM workout_calendar_events
        WHERE user_id = ?
        ORDER BY scheduled_date, id
        """,
        (user_id,),
    )

    measurements = _rows(
        connection,
        """
        SELECT
            measured_date, weight, chest, waist, hips, neck, arm, thigh, note
        FROM body_measurements
        WHERE user_id = ?
        ORDER BY measured_date, id
        """,
        (user_id,),
    )

    # Питание: продукты, цели, записи дневника, рецепты, вода и приёмы пищи.
    foods = _rows(
        connection,
        """
        SELECT id, name, calories, protein, fat, carbs, barcode
        FROM nutrition_foods
        WHERE user_id = ?
        ORDER BY id
        """,
        (user_id,),
    )

    targets_row = connection.execute(
        """
        SELECT calories, protein, fat, carbs, water_goal_ml
        FROM nutrition_targets
        WHERE user_id = ?
        """,
        (user_id,),
    ).fetchone()

    entries = _rows(
        connection,
        """
        SELECT
            food_id, recipe_id, entry_date, meal_type, food_name, amount_g,
            calories, protein, fat, carbs
        FROM nutrition_entries
        WHERE user_id = ?
        ORDER BY entry_date, id
        """,
        (user_id,),
    )

    recipes = []
    for recipe in _rows(
        connection,
        """
        SELECT
            id, name, servings, cooked_weight_g, created_at, updated_at
        FROM nutrition_recipes
        WHERE user_id = ?
        ORDER BY id
        """,
        (user_id,),
    ):
        recipe["items"] = _rows(
            connection,
            """
            SELECT
                food_id, name, calories, protein, fat, carbs, amount_g
            FROM nutrition_recipe_items
            WHERE recipe_id = ?
            ORDER BY item_order, id
            """,
            (recipe["id"],),
        )
        recipes.append(recipe)

    water_logs = _rows(
        connection,
        """
        SELECT entry_date, amount_ml, created_at
        FROM nutrition_water_logs
        WHERE user_id = ?
        ORDER BY entry_date, id
        """,
        (user_id,),
    )

    meal_templates = []
    for template in _rows(
        connection,
        """
        SELECT id, name, meal_type, created_at, updated_at
        FROM nutrition_meal_templates
        WHERE user_id = ?
        ORDER BY id
        """,
        (user_id,),
    ):
        template_id = template.pop("id")
        template["items"] = _rows(
            connection,
            """
            SELECT
                food_id, recipe_id, name, calories, protein, fat, carbs,
                amount_g
            FROM nutrition_meal_template_items
            WHERE template_id = ?
            ORDER BY item_order, id
            """,
            (template_id,),
        )
        meal_templates.append(template)

    # Фото прогресса: в архив попадают только реально существующие файлы.
    photo_rows = _rows(
        connection,
        """
        SELECT taken_date, pose, note, file_name, mime_type, created_at
        FROM progress_photos
        WHERE user_id = ?
        ORDER BY taken_date, id
        """,
        (user_id,),
    )

    progress_photos = []
    for photo in photo_rows:
        file_name = Path(photo["file_name"]).name
        photo_path = PROGRESS_DIR / file_name
        if not photo_path.is_file():
            continue

        progress_photos.append(
            {
                "taken_date": photo["taken_date"],
                "pose": photo["pose"],
                "note": photo["note"],
                "file": f"photos/{file_name}",
                "mime_type": photo["mime_type"],
                "created_at": photo["created_at"],
            }
        )

    return {
        "format": BACKUP_FORMAT,
        "version": BACKUP_VERSION,
        "exported_at": datetime.now(timezone.utc).strftime(
            "%Y-%m-%dT%H:%M:%SZ"
        ),
        "account": account,
        "profile": profile,
        "exercises": exercises,
        "programs": programs,
        "sessions": sessions,
        "calendar_events": calendar_events,
        "measurements": measurements,
        "nutrition": {
            "foods": foods,
            "targets": dict(targets_row) if targets_row else None,
            "entries": entries,
            "recipes": recipes,
            "water_logs": water_logs,
            "meal_templates": meal_templates,
        },
        "progress_photos": progress_photos,
        "notifications": get_preferences_for_backup(connection, user_id),
    }


# Скачиваем полный бэкап одним ZIP-архивом.
@router.get("/export")
def export_backup(current_user: dict = Depends(get_current_user)):
    user_id = current_user["id"]

    with get_connection() as connection:
        ensure_optional_tables(connection)
        document = build_backup_document(connection, user_id)

    buffer = io.BytesIO()

    try:
        with zipfile.ZipFile(
            buffer,
            mode="w",
            compression=zipfile.ZIP_DEFLATED,
        ) as archive:
            # Аватар: если файл исчез с диска, просто не кладём его в архив.
            profile = document.get("profile")
            if profile and profile.get("avatar"):
                avatar_name = Path(profile["avatar"]).name
                avatar_path = AVATAR_DIR / avatar_name
                if avatar_path.is_file():
                    archive.write(
                        avatar_path,
                        profile["avatar"],
                        compress_type=zipfile.ZIP_STORED,
                    )
                else:
                    profile["avatar"] = None
                    profile["avatar_mime"] = None

            # Фото прогресса: пропускаем те, чьих файлов уже нет.
            written_photos = []
            for photo in document["progress_photos"]:
                file_name = Path(photo["file"]).name
                photo_path = PROGRESS_DIR / file_name
                if not photo_path.is_file():
                    continue

                archive.write(
                    photo_path,
                    photo["file"],
                    compress_type=zipfile.ZIP_STORED,
                )
                written_photos.append(photo)

            document["progress_photos"] = written_photos

            # Манифест пишем последним, чтобы он соответствовал архиву.
            archive.writestr(
                MANIFEST_NAME,
                json.dumps(document, ensure_ascii=False, indent=2),
            )
    except OSError as error:
        raise HTTPException(
            status_code=500,
            detail="Не удалось собрать файлы бэкапа.",
        ) from error

    timestamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    filename = f"coach-backup-{timestamp}.zip"

    return Response(
        content=buffer.getvalue(),
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )


# ============================================
# CSV-ВЫГРУЗКИ
# ============================================


def _csv_cell(value) -> str:
    if value is None:
        return ""

    if isinstance(value, float) and value.is_integer():
        return str(int(value))

    return str(value)


def _build_csv(headers: list[str], rows: list[list]) -> str:
    output = io.StringIO()
    writer = csv.writer(output, delimiter=";", lineterminator="\r\n")
    writer.writerow(headers)

    for row in rows:
        writer.writerow([_csv_cell(value) for value in row])

    # BOM помогает Excel на Windows корректно открыть кириллицу.
    return "\ufeff" + output.getvalue()


# Выгружаем тренировки или замеры в CSV (открывается в Excel и таблицах).
@router.get("/export/csv")
def export_csv(
    dataset: Literal["workouts", "measurements"] = Query(..., alias="type"),
    current_user: dict = Depends(get_current_user),
):
    user_id = current_user["id"]

    with get_connection() as connection:
        ensure_optional_tables(connection)

        if dataset == "workouts":
            headers = [
                "session_id",
                "started_at",
                "finished_at",
                "program",
                "day",
                "exercise",
                "muscle_group",
                "set_number",
                "weight_kg",
                "reps",
                "is_completed",
            ]
            rows = [
                [
                    row["session_id"],
                    row["started_at"],
                    row["finished_at"],
                    row["program_name"],
                    row["day_name"],
                    row["exercise_name"],
                    row["muscle_group"],
                    row["set_number"],
                    row["weight"],
                    row["reps"],
                    row["is_completed"],
                ]
                for row in connection.execute(
                    """
                    SELECT
                        session.id AS session_id,
                        session.started_at,
                        session.finished_at,
                        program.name AS program_name,
                        day.name AS day_name,
                        session_exercise.name AS exercise_name,
                        session_exercise.muscle_group,
                        workout_set.set_number,
                        workout_set.weight,
                        workout_set.reps,
                        workout_set.is_completed
                    FROM workout_sessions AS session
                    JOIN workout_programs AS program
                        ON program.id = session.program_id
                    JOIN workout_days AS day
                        ON day.id = session.day_id
                    JOIN workout_session_exercises AS session_exercise
                        ON session_exercise.session_id = session.id
                    LEFT JOIN workout_sets AS workout_set
                        ON workout_set.session_exercise_id = session_exercise.id
                    WHERE session.user_id = ?
                    ORDER BY
                        session.started_at,
                        session.id,
                        session_exercise.exercise_order,
                        session_exercise.id,
                        workout_set.set_number
                    """,
                    (user_id,),
                ).fetchall()
            ]
            filename_prefix = "workouts"
        else:
            headers = [
                "measured_date",
                "weight",
                "chest",
                "waist",
                "hips",
                "neck",
                "arm",
                "thigh",
                "note",
            ]
            rows = [
                [
                    row["measured_date"],
                    row["weight"],
                    row["chest"],
                    row["waist"],
                    row["hips"],
                    row["neck"],
                    row["arm"],
                    row["thigh"],
                    row["note"],
                ]
                for row in connection.execute(
                    """
                    SELECT
                        measured_date, weight, chest, waist, hips, neck,
                        arm, thigh, note
                    FROM body_measurements
                    WHERE user_id = ?
                    ORDER BY measured_date, id
                    """,
                    (user_id,),
                ).fetchall()
            ]
            filename_prefix = "measurements"

    timestamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    filename = f"coach-{filename_prefix}-{timestamp}.csv"

    return Response(
        content=_build_csv(headers, rows),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )


# ============================================
# РАЗБОР И ПРОВЕРКА БЭКАПА
# ============================================


def _validation_error(detail: str) -> HTTPException:
    return HTTPException(status_code=422, detail=detail)


def _validate_zip_path(value: str, field: str) -> str:
    if not value or "\\" in value:
        raise _validation_error(f"Некорректный путь к файлу: {field}.")

    path = PurePosixPath(value)

    if path.is_absolute() or ".." in path.parts or not path.name:
        raise _validation_error(f"Некорректный путь к файлу: {field}.")

    return value


def _read_zip_entry(
    archive: zipfile.ZipFile,
    path: str,
    max_size: int,
    total_counter: list[int],
    label: str,
) -> bytes:
    _validate_zip_path(path, label)

    try:
        info = archive.getinfo(path)
    except KeyError as error:
        raise _validation_error(
            f"В архиве отсутствует файл: {label}.",
        ) from error

    if info.is_dir():
        raise _validation_error(f"Ожидался файл, а не папка: {label}.")

    if info.file_size > max_size:
        raise HTTPException(
            status_code=413,
            detail=f"Файл {label} превышает допустимый размер.",
        )

    # Защита от zip-бомб: ограничиваем суммарный распакованный объём.
    total_counter[0] += info.file_size
    if total_counter[0] > MAX_UNPACKED_FILES_SIZE:
        raise HTTPException(
            status_code=413,
            detail="Суммарный размер файлов в архиве слишком большой.",
        )

    try:
        data = archive.read(info)
    except (OSError, zipfile.BadZipFile, RuntimeError) as error:
        raise _validation_error(
            f"Не удалось прочитать файл из архива: {label}.",
        ) from error

    if not data:
        raise _validation_error(f"Файл {label} пустой.")

    return data


def _validate_document(document: BackupDocument, archive: zipfile.ZipFile):
    # Профиль проверяем той же моделью, что и сохранение профиля.
    if document.profile is not None:
        try:
            ProfileData(
                age=document.profile.age,
                height=document.profile.height,
                weight=document.profile.weight,
                sex=document.profile.sex,
                goal=document.profile.goal,
                custom_goal=document.profile.custom_goal,
                timezone=document.profile.timezone or "Europe/Moscow",
                weekly_workout_goal=document.profile.weekly_workout_goal,
            )
        except ValidationError as error:
            first = error.errors()[0]
            raise _validation_error(
                f"Некорректные данные профиля: {first['msg']}.",
            ) from error

        if len(document.profile.timezone) > 64:
            raise _validation_error("Слишком длинный часовой пояс.")

    # Уникальность идентификаторов нужна для корректного переноса связей.
    exercise_ids = set()
    for exercise in document.exercises:
        if exercise.id in exercise_ids:
            raise _validation_error("Дублируются ID упражнений в бэкапе.")
        exercise_ids.add(exercise.id)

    program_ids = set()
    day_ids = set()
    program_exercise_ids = set()

    for program in document.programs:
        if program.id in program_ids:
            raise _validation_error("Дублируются ID программ в бэкапе.")
        program_ids.add(program.id)

        for day in program.days:
            if day.id in day_ids:
                raise _validation_error("Дублируются ID дней программ в бэкапе.")
            day_ids.add(day.id)

            for exercise in day.exercises:
                if exercise.id in program_exercise_ids:
                    raise _validation_error(
                        "Дублируются ID упражнений программ в бэкапе.",
                    )
                program_exercise_ids.add(exercise.id)

    session_ids = set()
    for session in document.sessions:
        if session.id in session_ids:
            raise _validation_error("Дублируются ID тренировок в бэкапе.")
        session_ids.add(session.id)

    for event in document.calendar_events:
        try:
            date.fromisoformat(event.scheduled_date)
        except (TypeError, ValueError) as error:
            raise _validation_error(
                "Дата запланированной тренировки должна быть в формате "
                "ГГГГ-ММ-ДД.",
            ) from error

    measured_dates = set()
    measurement_fields = (
        "weight",
        "chest",
        "waist",
        "hips",
        "neck",
        "arm",
        "thigh",
    )

    for measurement in document.measurements:
        try:
            measured_date = validate_measured_date(measurement.measured_date)
        except ValueError as error:
            raise _validation_error(str(error)) from error

        if measured_date in measured_dates:
            raise _validation_error(
                "В бэкапе есть два замера на одну дату.",
            )
        measured_dates.add(measured_date)

        if all(getattr(measurement, field) is None for field in measurement_fields):
            raise _validation_error(
                "Замер в бэкапе должен содержать хотя бы один показатель.",
            )

    food_ids = set()
    for food in document.nutrition.foods:
        if food.id in food_ids:
            raise _validation_error("Дублируются ID продуктов в бэкапе.")
        food_ids.add(food.id)

        if food.barcode:
            try:
                normalize_barcode(food.barcode)
            except HTTPException as error:
                raise _validation_error(
                    "Некорректный штрихкод продукта в бэкапе.",
                ) from error

    for entry in document.nutrition.entries:
        try:
            date.fromisoformat(entry.entry_date)
        except (TypeError, ValueError) as error:
            raise _validation_error(
                "Дата записи питания должна быть в формате ГГГГ-ММ-ДД.",
            ) from error

        if entry.meal_type not in NUTRITION_MEALS:
            raise _validation_error(
                "Запись питания содержит недопустимый приём пищи.",
            )

    recipe_ids = set()
    for recipe in document.nutrition.recipes:
        if recipe.id in recipe_ids:
            raise _validation_error("Дублируются ID рецептов в бэкапе.")
        recipe_ids.add(recipe.id)

        if not recipe.items:
            raise _validation_error("Рецепт в бэкапе не содержит ингредиентов.")

    for water_log in document.nutrition.water_logs:
        try:
            date.fromisoformat(water_log.entry_date)
        except (TypeError, ValueError) as error:
            raise _validation_error(
                "Дата записи воды должна быть в формате ГГГГ-ММ-ДД.",
            ) from error

    for template in document.nutrition.meal_templates:
        if template.meal_type not in NUTRITION_MEALS:
            raise _validation_error(
                "Шаблон приёма пищи содержит недопустимый приём пищи.",
            )

        if not template.items:
            raise _validation_error("Шаблон приёма пищи в бэкапе пуст.")

    total_counter = [0]

    # Проверяем аватар.
    if document.profile is not None and document.profile.avatar:
        if document.profile.avatar_mime not in AVATAR_IMAGE_TYPES:
            raise _validation_error("Недопустимый формат аватара в бэкапе.")

        _read_zip_entry(
            archive,
            document.profile.avatar,
            MAX_AVATAR_SIZE,
            total_counter,
            "аватар",
        )

    # Проверяем фото прогресса.
    for photo in document.progress_photos:
        if photo.pose not in POSES:
            raise _validation_error("Фото в бэкапе содержит недопустимый ракурс.")

        if photo.mime_type not in PHOTO_IMAGE_TYPES:
            raise _validation_error("Фото в бэкапе имеет недопустимый формат.")

        try:
            validate_taken_date(photo.taken_date)
        except ValueError as error:
            raise _validation_error(str(error)) from error

        if len(photo.note) > 300:
            raise _validation_error("Заметка к фото длиннее 300 символов.")

        _read_zip_entry(
            archive,
            photo.file,
            MAX_PHOTO_SIZE,
            total_counter,
            "фото прогресса",
        )


def parse_backup_archive(
    data: bytes,
) -> tuple[BackupDocument, zipfile.ZipFile]:
    try:
        archive = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile as error:
        raise HTTPException(
            status_code=400,
            detail="Файл не является ZIP-архивом Coach.",
        ) from error

    try:
        try:
            manifest_info = archive.getinfo(MANIFEST_NAME)
        except KeyError as error:
            raise HTTPException(
                status_code=400,
                detail="В архиве нет файла coach-backup.json.",
            ) from error

        if manifest_info.file_size > MAX_MANIFEST_SIZE:
            raise HTTPException(
                status_code=413,
                detail="Файл coach-backup.json слишком большой.",
            )

        try:
            manifest_bytes = archive.read(manifest_info)
            raw = json.loads(manifest_bytes.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError, OSError) as error:
            raise HTTPException(
                status_code=400,
                detail="Не удалось прочитать данные бэкапа.",
            ) from error

        if not isinstance(raw, dict):
            raise HTTPException(
                status_code=400,
                detail="Повреждённый формат бэкапа Coach.",
            )

        if raw.get("format") != BACKUP_FORMAT:
            raise HTTPException(
                status_code=400,
                detail="Это не бэкап Coach.",
            )

        version = raw.get("version")
        if not isinstance(version, int) or isinstance(version, bool):
            raise HTTPException(
                status_code=400,
                detail="Не указана версия бэкапа.",
            )

        if version != BACKUP_VERSION:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Версия бэкапа {version} не поддерживается. "
                    f"Нужна версия {BACKUP_VERSION}."
                ),
            )

        try:
            document = BackupDocument.model_validate(raw)
        except ValidationError as error:
            first = error.errors()[0]
            location = ".".join(str(part) for part in first["loc"])
            raise _validation_error(
                f"Некорректные данные бэкапа ({location}): {first['msg']}.",
            ) from error

        _validate_document(document, archive)
    except Exception:
        archive.close()
        raise

    return document, archive


# ============================================
# ИМПОРТ
# ============================================


def _collect_user_files(connection, user_id: int) -> list[Path]:
    files: list[Path] = []

    profile = connection.execute(
        "SELECT avatar_url FROM profiles WHERE user_id = ?",
        (user_id,),
    ).fetchone()

    if profile and profile["avatar_url"]:
        avatar_path = AVATAR_DIR / Path(profile["avatar_url"]).name
        if avatar_path.is_file():
            files.append(avatar_path)

    for row in connection.execute(
        "SELECT file_name FROM progress_photos WHERE user_id = ?",
        (user_id,),
    ).fetchall():
        photo_path = PROGRESS_DIR / Path(row["file_name"]).name
        if photo_path.is_file():
            files.append(photo_path)

    return files


def _delete_user_data(connection, user_id: int):
    # Порядок важен: сначала дочерние таблицы, затем родительские.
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
        (user_id,),
    )
    connection.execute(
        """
        DELETE FROM workout_session_exercises
        WHERE session_id IN (
            SELECT id FROM workout_sessions WHERE user_id = ?
        )
        """,
        (user_id,),
    )
    connection.execute(
        "DELETE FROM workout_sessions WHERE user_id = ?",
        (user_id,),
    )
    connection.execute(
        "DELETE FROM workout_calendar_events WHERE user_id = ?",
        (user_id,),
    )
    connection.execute(
        """
        DELETE FROM nutrition_meal_template_items
        WHERE template_id IN (
            SELECT id FROM nutrition_meal_templates WHERE user_id = ?
        )
        """,
        (user_id,),
    )
    connection.execute(
        "DELETE FROM nutrition_meal_templates WHERE user_id = ?",
        (user_id,),
    )
    connection.execute(
        """
        DELETE FROM nutrition_recipe_items
        WHERE recipe_id IN (
            SELECT id FROM nutrition_recipes WHERE user_id = ?
        )
        """,
        (user_id,),
    )
    connection.execute(
        "DELETE FROM nutrition_recipes WHERE user_id = ?",
        (user_id,),
    )
    connection.execute(
        "DELETE FROM nutrition_water_logs WHERE user_id = ?",
        (user_id,),
    )
    connection.execute(
        "DELETE FROM nutrition_entries WHERE user_id = ?",
        (user_id,),
    )
    connection.execute(
        "DELETE FROM nutrition_foods WHERE user_id = ?",
        (user_id,),
    )
    connection.execute(
        "DELETE FROM nutrition_targets WHERE user_id = ?",
        (user_id,),
    )
    connection.execute(
        "DELETE FROM body_measurements WHERE user_id = ?",
        (user_id,),
    )
    connection.execute(
        "DELETE FROM progress_photos WHERE user_id = ?",
        (user_id,),
    )
    # Настройки напоминаний восстановим из бэкапа, если они там есть.
    # Push-устройства и журнал отправок не трогаем: они относятся к телефону.
    connection.execute(
        "DELETE FROM push_preferences WHERE user_id = ?",
        (user_id,),
    )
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
        (user_id,),
    )
    connection.execute(
        """
        DELETE FROM workout_days
        WHERE program_id IN (
            SELECT id FROM workout_programs WHERE user_id = ?
        )
        """,
        (user_id,),
    )
    connection.execute(
        "DELETE FROM workout_programs WHERE user_id = ?",
        (user_id,),
    )
    connection.execute(
        "DELETE FROM profiles WHERE user_id = ?",
        (user_id,),
    )
    connection.execute(
        "DELETE FROM exercises WHERE user_id = ?",
        (user_id,),
    )


def _profile_insert_values(profile: BackupProfile) -> tuple:
    return (
        profile.age,
        profile.height,
        profile.weight,
        profile.sex,
        profile.goal,
        profile.custom_goal,
        profile.timezone or "Europe/Moscow",
        profile.weekly_workout_goal or 3,
    )


def _insert_profile(connection, user_id: int, profile: BackupProfile):
    connection.execute(
        """
        INSERT INTO profiles (
            user_id, age, height, weight, sex, goal, custom_goal,
            timezone, weekly_workout_goal
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (user_id, *_profile_insert_values(profile)),
    )


def _merge_profile(connection, user_id: int, profile: BackupProfile):
    existing = connection.execute(
        "SELECT * FROM profiles WHERE user_id = ?",
        (user_id,),
    ).fetchone()

    if existing is None:
        _insert_profile(connection, user_id, profile)
        return

    # Пустая заготовка появляется после синхронизации веса из замера:
    # в таком случае переносим профиль из бэкапа целиком.
    is_stub = (
        existing["age"] is None
        and existing["height"] is None
        and existing["sex"] is None
        and existing["goal"] is None
        and not existing["custom_goal"]
    )

    if is_stub:
        connection.execute(
            """
            UPDATE profiles
            SET age = ?,
                height = ?,
                sex = ?,
                goal = ?,
                custom_goal = ?,
                timezone = ?,
                weekly_workout_goal = ?
            WHERE user_id = ?
            """,
            (
                profile.age,
                profile.height,
                profile.sex,
                profile.goal,
                profile.custom_goal,
                profile.timezone or "Europe/Moscow",
                profile.weekly_workout_goal or 3,
                user_id,
            ),
        )
        return

    # В режиме merge заполняем только пустые поля, не затирая текущие.
    values = {
        "age": profile.age,
        "height": profile.height,
        "weight": profile.weight,
        "sex": profile.sex,
        "goal": profile.goal,
        "custom_goal": profile.custom_goal,
        "timezone": profile.timezone or "Europe/Moscow",
    }

    updates = {
        field: value
        for field, value in values.items()
        if existing[field] in (None, "") and value not in (None, "")
    }

    if not updates:
        return

    assignments = ", ".join(f"{field} = ?" for field in updates)
    connection.execute(
        f"UPDATE profiles SET {assignments} WHERE user_id = ?",
        [*updates.values(), user_id],
    )


def _save_notification_preferences(
    connection,
    user_id: int,
    preferences: BackupNotifications,
):
    connection.execute(
        """
        INSERT INTO push_preferences (
            user_id, workouts_enabled, water_enabled, meals_enabled,
            workout_reminder_hour, water_start_hour, water_end_hour,
            water_interval_hours, breakfast_hour, lunch_hour, dinner_hour
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
            workouts_enabled = excluded.workouts_enabled,
            water_enabled = excluded.water_enabled,
            meals_enabled = excluded.meals_enabled,
            workout_reminder_hour = excluded.workout_reminder_hour,
            water_start_hour = excluded.water_start_hour,
            water_end_hour = excluded.water_end_hour,
            water_interval_hours = excluded.water_interval_hours,
            breakfast_hour = excluded.breakfast_hour,
            lunch_hour = excluded.lunch_hour,
            dinner_hour = excluded.dinner_hour,
            updated_at = CURRENT_TIMESTAMP
        """,
        (
            user_id,
            int(preferences.workouts_enabled),
            int(preferences.water_enabled),
            int(preferences.meals_enabled),
            preferences.workout_reminder_hour,
            preferences.water_start_hour,
            preferences.water_end_hour,
            preferences.water_interval_hours,
            preferences.breakfast_hour,
            preferences.lunch_hour,
            preferences.dinner_hour,
        ),
    )


def _import_document(
    connection,
    user_id: int,
    document: BackupDocument,
    archive: zipfile.ZipFile,
    mode: str,
    created_files: list[Path],
) -> dict:
    counts = {
        "profile": 0,
        "avatar": 0,
        "notification_settings": 0,
        "exercises": 0,
        "workout_programs": 0,
        "workout_days": 0,
        "workout_exercises": 0,
        "workout_sessions": 0,
        "workout_session_exercises": 0,
        "workout_sets": 0,
        "calendar_events": 0,
        "measurements": 0,
        "nutrition_foods": 0,
        "nutrition_targets": 0,
        "nutrition_entries": 0,
        "nutrition_recipes": 0,
        "nutrition_recipe_items": 0,
        "nutrition_water": 0,
        "nutrition_meal_templates": 0,
        "nutrition_meal_template_items": 0,
        "progress_photos": 0,
    }
    skipped = {
        "avatar": 0,
        "workout_sessions": 0,
        "calendar_events": 0,
        "measurements": 0,
        "nutrition_targets": 0,
        "nutrition_water": 0,
        "nutrition_meal_templates": 0,
    }

    # 1. Профиль.
    if document.profile is not None:
        if mode == "replace":
            _insert_profile(connection, user_id, document.profile)
            counts["profile"] = 1
        else:
            had_profile = connection.execute(
                "SELECT 1 FROM profiles WHERE user_id = ?",
                (user_id,),
            ).fetchone() is not None
            _merge_profile(connection, user_id, document.profile)
            counts["profile"] = 0 if had_profile else 1

    # 2. Аватар.
    if document.profile is not None and document.profile.avatar:
        current = connection.execute(
            "SELECT avatar_url FROM profiles WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        has_avatar = current is not None and bool(current["avatar_url"])

        if mode == "merge" and has_avatar:
            skipped["avatar"] = 1
        else:
            extension = AVATAR_IMAGE_TYPES[document.profile.avatar_mime]
            avatar_bytes = _read_zip_entry(
                archive,
                document.profile.avatar,
                MAX_AVATAR_SIZE,
                [0],
                "аватар",
            )

            AVATAR_DIR.mkdir(parents=True, exist_ok=True)
            filename = f"{user_id}_{uuid4().hex}{extension}"
            destination = AVATAR_DIR / filename
            destination.write_bytes(avatar_bytes)
            created_files.append(destination)

            avatar_url = f"/uploads/avatars/{filename}"
            connection.execute(
                """
                INSERT INTO profiles (user_id, avatar_url)
                VALUES (?, ?)
                ON CONFLICT(user_id) DO UPDATE SET
                    avatar_url = excluded.avatar_url
                """,
                (user_id, avatar_url),
            )
            counts["avatar"] = 1

    # 2a. Настройки push-напоминаний (если они есть в бэкапе).
    if document.notifications is not None:
        _save_notification_preferences(connection, user_id, document.notifications)
        counts["notification_settings"] = 1

    # 3. Библиотека упражнений: в merge переиспользуем совпадающие.
    exercise_map: dict[int, int] = {}
    existing_exercises = {}
    for row in connection.execute(
        """
        SELECT id, name, muscle_group, equipment
        FROM exercises
        WHERE user_id = ?
        """,
        (user_id,),
    ).fetchall():
        key = (
            row["name"].strip().casefold(),
            row["muscle_group"],
            row["equipment"],
        )
        existing_exercises.setdefault(key, row["id"])

    for exercise in document.exercises:
        key = (
            exercise.name.strip().casefold(),
            exercise.muscle_group,
            exercise.equipment,
        )

        if key in existing_exercises:
            exercise_map[exercise.id] = existing_exercises[key]
            continue

        cursor = connection.execute(
            """
            INSERT INTO exercises (name, muscle_group, equipment, user_id)
            VALUES (?, ?, ?, ?)
            """,
            (
                exercise.name.strip(),
                exercise.muscle_group,
                exercise.equipment,
                user_id,
            ),
        )
        new_id = cursor.lastrowid
        existing_exercises[key] = new_id
        exercise_map[exercise.id] = new_id
        counts["exercises"] += 1

    # 4. Продукты питания: в merge сопоставляем по названию или штрихкоду.
    food_map: dict[int, int] = {}
    existing_foods = {}
    existing_barcodes = {}
    for row in connection.execute(
        "SELECT id, name, barcode FROM nutrition_foods WHERE user_id = ?",
        (user_id,),
    ).fetchall():
        existing_foods.setdefault(row["name"].strip().casefold(), row["id"])
        if row["barcode"]:
            existing_barcodes.setdefault(row["barcode"], row["id"])

    for food in document.nutrition.foods:
        key = food.name.strip().casefold()
        barcode = normalize_barcode(food.barcode) if food.barcode else None

        if key in existing_foods:
            mapped_id = existing_foods[key]
            food_map[food.id] = mapped_id

            # Если у текущего продукта не было штрихкода, дополняем его.
            if barcode and barcode not in existing_barcodes:
                cursor = connection.execute(
                    """
                    UPDATE nutrition_foods SET barcode = ?
                    WHERE id = ? AND user_id = ? AND barcode IS NULL
                    """,
                    (barcode, mapped_id, user_id),
                )
                if cursor.rowcount:
                    existing_barcodes[barcode] = mapped_id
            continue

        if barcode and barcode in existing_barcodes:
            food_map[food.id] = existing_barcodes[barcode]
            continue

        cursor = connection.execute(
            """
            INSERT INTO nutrition_foods (
                user_id, name, calories, protein, fat, carbs, barcode
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user_id,
                food.name.strip(),
                food.calories,
                food.protein,
                food.fat,
                food.carbs,
                barcode,
            ),
        )
        new_id = cursor.lastrowid
        existing_foods[key] = new_id
        if barcode:
            existing_barcodes[barcode] = new_id
        food_map[food.id] = new_id
        counts["nutrition_foods"] += 1

    # 5. Цели по КБЖУ и воде.
    targets = document.nutrition.targets
    if targets is not None:
        has_targets = connection.execute(
            "SELECT 1 FROM nutrition_targets WHERE user_id = ?",
            (user_id,),
        ).fetchone() is not None

        if mode == "merge" and has_targets:
            skipped["nutrition_targets"] = 1
        else:
            connection.execute(
                """
                INSERT INTO nutrition_targets (
                    user_id, calories, protein, fat, carbs, water_goal_ml,
                    updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                ON CONFLICT(user_id) DO UPDATE SET
                    calories = excluded.calories,
                    protein = excluded.protein,
                    fat = excluded.fat,
                    carbs = excluded.carbs,
                    water_goal_ml = excluded.water_goal_ml,
                    updated_at = CURRENT_TIMESTAMP
                """,
                (
                    user_id,
                    targets.calories,
                    targets.protein,
                    targets.fat,
                    targets.carbs,
                    targets.water_goal_ml or 2000,
                ),
            )
            counts["nutrition_targets"] = 1

    # 5.1. Рецепты и их ингредиенты. Импортируем до записей дневника,
    # чтобы восстановить ссылки recipe_id.
    recipe_map: dict[int, int] = {}
    existing_recipes = {}
    if mode == "merge":
        for row in connection.execute(
            "SELECT id, name FROM nutrition_recipes WHERE user_id = ?",
            (user_id,),
        ).fetchall():
            existing_recipes.setdefault(row["name"].strip().casefold(), row["id"])

    for recipe in document.nutrition.recipes:
        recipe_key = recipe.name.strip().casefold()
        if mode == "merge" and recipe_key in existing_recipes:
            recipe_map[recipe.id] = existing_recipes[recipe_key]
            continue

        cursor = connection.execute(
            """
            INSERT INTO nutrition_recipes (
                user_id, name, servings, cooked_weight_g,
                created_at, updated_at
            )
            VALUES (
                ?, ?, ?, ?,
                COALESCE(?, CURRENT_TIMESTAMP),
                COALESCE(?, CURRENT_TIMESTAMP)
            )
            """,
            (
                user_id,
                recipe.name.strip(),
                recipe.servings,
                recipe.cooked_weight_g,
                recipe.created_at,
                recipe.updated_at,
            ),
        )
        new_recipe_id = cursor.lastrowid
        recipe_map[recipe.id] = new_recipe_id
        existing_recipes[recipe_key] = new_recipe_id
        counts["nutrition_recipes"] += 1

        for index, item in enumerate(recipe.items):
            mapped_food_id = (
                food_map.get(item.food_id)
                if item.food_id is not None
                else None
            )
            connection.execute(
                """
                INSERT INTO nutrition_recipe_items (
                    recipe_id, food_id, name, calories, protein, fat, carbs,
                    amount_g, item_order
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    new_recipe_id,
                    mapped_food_id,
                    item.name.strip(),
                    item.calories,
                    item.protein,
                    item.fat,
                    item.carbs,
                    item.amount_g,
                    index + 1,
                ),
            )
            counts["nutrition_recipe_items"] += 1

    # 6. Записи дневника питания.
    for entry in document.nutrition.entries:
        mapped_food_id = (
            food_map.get(entry.food_id)
            if entry.food_id is not None
            else None
        )
        mapped_recipe_id = (
            recipe_map.get(entry.recipe_id)
            if entry.recipe_id is not None
            else None
        )
        connection.execute(
            """
            INSERT INTO nutrition_entries (
                user_id, food_id, recipe_id, entry_date, meal_type, food_name,
                amount_g, calories, protein, fat, carbs
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user_id,
                mapped_food_id,
                mapped_recipe_id,
                entry.entry_date,
                entry.meal_type,
                entry.food_name,
                entry.amount_g,
                entry.calories,
                entry.protein,
                entry.fat,
                entry.carbs,
            ),
        )
        counts["nutrition_entries"] += 1

    # 6.1. Вода: в merge пропускаем уже существующие записи журнала.
    for water_log in document.nutrition.water_logs:
        if mode == "merge" and water_log.created_at:
            duplicate = connection.execute(
                """
                SELECT 1 FROM nutrition_water_logs
                WHERE user_id = ? AND entry_date = ? AND amount_ml = ?
                  AND created_at = ?
                """,
                (
                    user_id,
                    water_log.entry_date,
                    water_log.amount_ml,
                    water_log.created_at,
                ),
            ).fetchone()
            if duplicate is not None:
                skipped["nutrition_water"] += 1
                continue

        connection.execute(
            """
            INSERT INTO nutrition_water_logs (
                user_id, entry_date, amount_ml, created_at
            )
            VALUES (?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP))
            """,
            (
                user_id,
                water_log.entry_date,
                water_log.amount_ml,
                water_log.created_at,
            ),
        )
        counts["nutrition_water"] += 1

    # 6.2. Шаблоны приёмов пищи. В merge пропускаем уже сохранённые шаблоны.
    existing_templates = set()
    if mode == "merge":
        for row in connection.execute(
            """
            SELECT name, meal_type FROM nutrition_meal_templates
            WHERE user_id = ?
            """,
            (user_id,),
        ).fetchall():
            existing_templates.add((row["name"].strip().casefold(), row["meal_type"]))

    for template in document.nutrition.meal_templates:
        template_key = (template.name.strip().casefold(), template.meal_type)
        if mode == "merge" and template_key in existing_templates:
            skipped["nutrition_meal_templates"] += 1
            continue

        cursor = connection.execute(
            """
            INSERT INTO nutrition_meal_templates (
                user_id, name, meal_type, created_at, updated_at
            )
            VALUES (
                ?, ?, ?,
                COALESCE(?, CURRENT_TIMESTAMP),
                COALESCE(?, CURRENT_TIMESTAMP)
            )
            """,
            (
                user_id,
                template.name.strip(),
                template.meal_type,
                template.created_at,
                template.updated_at,
            ),
        )
        template_id = cursor.lastrowid
        existing_templates.add(template_key)
        counts["nutrition_meal_templates"] += 1

        for index, item in enumerate(template.items):
            mapped_food_id = (
                food_map.get(item.food_id)
                if item.food_id is not None
                else None
            )
            mapped_recipe_id = (
                recipe_map.get(item.recipe_id)
                if item.recipe_id is not None
                else None
            )
            connection.execute(
                """
                INSERT INTO nutrition_meal_template_items (
                    template_id, food_id, recipe_id, name, calories, protein,
                    fat, carbs, amount_g, item_order
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    template_id,
                    mapped_food_id,
                    mapped_recipe_id,
                    item.name.strip(),
                    item.calories,
                    item.protein,
                    item.fat,
                    item.carbs,
                    item.amount_g,
                    index + 1,
                ),
            )
            counts["nutrition_meal_template_items"] += 1

    # 7. Замеры тела: в merge пропускаем даты, которые уже есть.
    existing_dates = set()
    if mode == "merge":
        existing_dates = {
            row["measured_date"]
            for row in connection.execute(
                """
                SELECT measured_date
                FROM body_measurements
                WHERE user_id = ?
                """,
                (user_id,),
            ).fetchall()
        }

    for measurement in document.measurements:
        if measurement.measured_date in existing_dates:
            skipped["measurements"] += 1
            continue

        connection.execute(
            """
            INSERT INTO body_measurements (
                user_id, measured_date, weight, chest, waist, hips,
                neck, arm, thigh, note
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user_id,
                measurement.measured_date,
                measurement.weight,
                measurement.chest,
                measurement.waist,
                measurement.hips,
                measurement.neck,
                measurement.arm,
                measurement.thigh,
                measurement.note.strip(),
            ),
        )
        existing_dates.add(measurement.measured_date)
        counts["measurements"] += 1

    # 8. Программы, дни и упражнения. Всегда создаём новые записи,
    # чтобы не конфликтовать с текущими ID и не затирать чужие программы.
    program_map: dict[int, int] = {}
    day_map: dict[int, int] = {}
    program_exercise_map: dict[int, int] = {}

    for program in document.programs:
        cursor = connection.execute(
            """
            INSERT INTO workout_programs (
                user_id, name, description, created_at
            )
            VALUES (?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP))
            """,
            (user_id, program.name, program.description, program.created_at),
        )
        new_program_id = cursor.lastrowid
        program_map[program.id] = new_program_id
        counts["workout_programs"] += 1

        for day in program.days:
            day_cursor = connection.execute(
                """
                INSERT INTO workout_days (program_id, name, day_order)
                VALUES (?, ?, ?)
                """,
                (new_program_id, day.name, day.day_order),
            )
            new_day_id = day_cursor.lastrowid
            day_map[day.id] = new_day_id
            counts["workout_days"] += 1

            for exercise in day.exercises:
                mapped_exercise_id = (
                    exercise_map.get(exercise.exercise_id)
                    if exercise.exercise_id is not None
                    else None
                )
                exercise_cursor = connection.execute(
                    """
                    INSERT INTO workout_exercises (
                        day_id, exercise_id, name, muscle_group, sets,
                        reps, weight, rest_seconds, exercise_order
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        new_day_id,
                        mapped_exercise_id,
                        exercise.name,
                        exercise.muscle_group,
                        exercise.sets,
                        exercise.reps,
                        exercise.weight,
                        exercise.rest_seconds,
                        exercise.exercise_order,
                    ),
                )
                program_exercise_map[exercise.id] = exercise_cursor.lastrowid
                counts["workout_exercises"] += 1

    # 9. История тренировок.
    has_active_session = connection.execute(
        """
        SELECT 1 FROM workout_sessions
        WHERE user_id = ? AND status = 'active'
        LIMIT 1
        """,
        (user_id,),
    ).fetchone() is not None

    for session in document.sessions:
        new_program_id = program_map.get(session.program_id)
        new_day_id = day_map.get(session.day_id)

        if new_program_id is None or new_day_id is None:
            skipped["workout_sessions"] += 1
            continue

        # Вторую активную тренировку не создаём: приложение ждёт одну.
        if session.status == "active":
            if has_active_session:
                skipped["workout_sessions"] += 1
                continue
            has_active_session = True

        session_cursor = connection.execute(
            """
            INSERT INTO workout_sessions (
                user_id, program_id, day_id, started_at, finished_at, status
            )
            VALUES (
                ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP), ?, ?
            )
            """,
            (
                user_id,
                new_program_id,
                new_day_id,
                session.started_at,
                session.finished_at,
                session.status,
            ),
        )
        new_session_id = session_cursor.lastrowid
        counts["workout_sessions"] += 1

        for exercise in session.exercises:
            mapped_exercise_id = (
                program_exercise_map.get(exercise.workout_exercise_id)
                if exercise.workout_exercise_id is not None
                else None
            )
            exercise_cursor = connection.execute(
                """
                INSERT INTO workout_session_exercises (
                    session_id, workout_exercise_id, name, muscle_group,
                    exercise_order, planned_sets, planned_reps,
                    planned_weight, rest_seconds
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    new_session_id,
                    mapped_exercise_id,
                    exercise.name,
                    exercise.muscle_group,
                    exercise.exercise_order,
                    exercise.planned_sets,
                    exercise.planned_reps,
                    exercise.planned_weight,
                    exercise.rest_seconds,
                ),
            )
            new_session_exercise_id = exercise_cursor.lastrowid
            counts["workout_session_exercises"] += 1

            for workout_set in exercise.sets:
                connection.execute(
                    """
                    INSERT INTO workout_sets (
                        session_exercise_id, set_number, weight, reps,
                        is_completed
                    )
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (
                        new_session_exercise_id,
                        workout_set.set_number,
                        workout_set.weight,
                        workout_set.reps,
                        workout_set.is_completed,
                    ),
                )
                counts["workout_sets"] += 1

    # 10. Запланированные тренировки в календаре.
    for event in document.calendar_events:
        new_program_id = program_map.get(event.program_id)
        new_day_id = day_map.get(event.day_id)

        if new_program_id is None or new_day_id is None:
            skipped["calendar_events"] += 1
            continue

        connection.execute(
            """
            INSERT INTO workout_calendar_events (
                user_id, program_id, day_id, scheduled_date, note, created_at
            )
            VALUES (?, ?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP))
            """,
            (
                user_id,
                new_program_id,
                new_day_id,
                event.scheduled_date,
                event.note.strip(),
                event.created_at,
            ),
        )
        counts["calendar_events"] += 1

    # 11. Фото прогресса: всегда создаём новые файлы и записи.
    for photo in document.progress_photos:
        photo_bytes = _read_zip_entry(
            archive,
            photo.file,
            MAX_PHOTO_SIZE,
            [0],
            "фото прогресса",
        )

        extension = PHOTO_IMAGE_TYPES[photo.mime_type]
        PROGRESS_DIR.mkdir(parents=True, exist_ok=True)
        filename = f"{user_id}_{uuid4().hex}{extension}"
        destination = PROGRESS_DIR / filename
        destination.write_bytes(photo_bytes)
        created_files.append(destination)

        connection.execute(
            """
            INSERT INTO progress_photos (
                user_id, taken_date, pose, note, file_name, mime_type,
                created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP))
            """,
            (
                user_id,
                photo.taken_date,
                photo.pose,
                photo.note.strip(),
                filename,
                photo.mime_type,
                photo.created_at,
            ),
        )
        counts["progress_photos"] += 1

    # Вес в профиле держим на уровне последнего замера.
    sync_profile_weight(connection, user_id)

    return {"counts": counts, "skipped": skipped}


# Импортируем ZIP-бэкап в аккаунт пользователя.
# mode=merge — добавить данные к текущим, mode=replace — заменить данные.
@router.post("/import")
async def import_backup(
    file: UploadFile = File(...),
    mode: str = Form("merge"),
    current_user: dict = Depends(get_current_user),
):
    if mode not in IMPORT_MODES:
        raise HTTPException(
            status_code=422,
            detail="Режим импорта должен быть merge или replace.",
        )

    data = await file.read(MAX_ARCHIVE_SIZE + 1)

    if len(data) > MAX_ARCHIVE_SIZE:
        raise HTTPException(
            status_code=413,
            detail="Файл бэкапа слишком большой (максимум 256 МБ).",
        )

    if not data:
        raise HTTPException(status_code=400, detail="Выбран пустой файл.")

    document, archive = parse_backup_archive(data)
    user_id = current_user["id"]
    created_files: list[Path] = []
    old_files: list[Path] = []

    try:
        try:
            with get_connection() as connection:
                ensure_optional_tables(connection)

                if mode == "replace":
                    old_files = _collect_user_files(connection, user_id)
                    _delete_user_data(connection, user_id)

                result = _import_document(
                    connection,
                    user_id,
                    document,
                    archive,
                    mode,
                    created_files,
                )
        except Exception:
            # Откат файлов: если транзакция не удалась, новых файлов не остаётся.
            for path in created_files:
                path.unlink(missing_ok=True)
            raise
    finally:
        archive.close()

    # Старые файлы удаляем только после успешного коммита базы.
    for path in old_files:
        path.unlink(missing_ok=True)

    message = (
        "Данные бэкапа добавлены к текущим."
        if mode == "merge"
        else "Данные аккаунта заменены данными из бэкапа."
    )

    return {
        "message": message,
        "mode": mode,
        "counts": result["counts"],
        "skipped": result["skipped"],
    }
