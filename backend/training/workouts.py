
# Инструменты FastAPI для создания маршрутов и проверки авторизации
from fastapi import APIRouter, Depends, HTTPException

# BaseModel описывает структуру входящих данных
from pydantic import BaseModel, Field
from typing import Literal

# Подключаем функцию для работы с базой данных
from training.database import get_connection

# Получаем информацию о пользователе из JWT-токена
from training.auth import get_current_user


# Создаём отдельный маршрутизатор тренировочных программ
router = APIRouter()


# Допустимые мышечные группы.
MuscleGroup = Literal[
    "chest",
    "back",
    "shoulders",
    "biceps",
    "triceps",
    "legs",
    "other"
]


# Описываем данные, которые пользователь передаёт при создании программы
class WorkoutProgramCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    description: str | None = None


# Данные для создания тренировочного дня
class WorkoutDayCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    day_order: int = Field(default=1, ge=1)


# Создаём новую тренировочную программу
@router.post("/programs")
def create_program(
    program: WorkoutProgramCreate,
    current_user: dict = Depends(get_current_user)
):
    # Сохраняем программу в базе данных
    with get_connection() as connection:
        cursor = connection.execute(
            """
            INSERT INTO workout_programs (user_id, name, description)
            VALUES (?, ?, ?)
            """,
            (
                current_user["id"],
                program.name,
                program.description
            )
        )

        # Получаем ID только что созданной программы
        program_id = cursor.lastrowid

    return {
        "message": "Workout program created",
        "id": program_id,
        "name": program.name,
        "description": program.description
    }


# Получаем список программ только текущего пользователя
@router.get("/programs")
def get_programs(
    current_user: dict = Depends(get_current_user)
):
    with get_connection() as connection:
        programs = connection.execute(
            """
            SELECT id, name, description, created_at
            FROM workout_programs
            WHERE user_id = ?
            ORDER BY id DESC
            """,
            (current_user["id"],)
        ).fetchall()

    # Преобразуем записи SQLite в обычные словари для JSON
    return [dict(program) for program in programs]


# Создаём тренировочный день внутри программы
@router.post("/programs/{program_id}/days")
def create_workout_day(
    program_id: int,
    day: WorkoutDayCreate,
    current_user: dict = Depends(get_current_user)
):
    with get_connection() as connection:

        # Проверяем, принадлежит ли программа пользователю
        program = connection.execute(
            """
            SELECT id FROM workout_programs
            WHERE id = ? AND user_id = ?
            """,
            (program_id, current_user["id"])
        ).fetchone()

        if program is None:
            raise HTTPException(
                status_code=404,
                detail="Workout program not found"
            )

        # Добавляем тренировочный день
        cursor = connection.execute(
            """
            INSERT INTO workout_days (program_id, name, day_order)
            VALUES (?, ?, ?)
            """,
            (program_id, day.name, day.day_order)
        )

        day_id = cursor.lastrowid

    return {
        "message": "Workout day created",
        "id": day_id,
        "program_id": program_id,
        "name": day.name,
        "day_order": day.day_order
    }


# Модель данных для создания упражнения внутри тренировочного дня
class WorkoutExerciseCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    muscle_group: MuscleGroup = "other"
    sets: int = Field(default=3, ge=1, le=20)
    reps: str = Field(default="8-12", max_length=20)
    weight: float | None = Field(default=None, ge=0)
    rest_seconds: int = Field(default=120, ge=0, le=600)
    exercise_order: int = Field(default=1, ge=1)


# Добавление упражнения в тренировочный день
@router.post("/days/{day_id}/exercises")
def add_workout_exercise(
    day_id: int,
    exercise: WorkoutExerciseCreate,
    current_user: dict = Depends(get_current_user)
):
    with get_connection() as connection:

        # Проверяем, что тренировочный день принадлежит пользователю.
        day = connection.execute(
            """
            SELECT workout_days.id
            FROM workout_days
            JOIN workout_programs
                ON workout_programs.id = workout_days.program_id
            WHERE workout_days.id = ?
              AND workout_programs.user_id = ?
            """,
            (day_id, current_user["id"])
        ).fetchone()

        if day is None:
            raise HTTPException(
                status_code=404,
                detail="Workout day not found"
            )

        # Автоматически определяем следующий порядковый номер.
        next_order = connection.execute(
            """
            SELECT COALESCE(MAX(exercise_order), 0) + 1
            FROM workout_exercises
            WHERE day_id = ?
            """,
            (day_id,)
        ).fetchone()[0]

        # Добавляем упражнение вместе с мышечной группой.
        cursor = connection.execute(
            """
            INSERT INTO workout_exercises (
                day_id,
                name,
                muscle_group,
                sets,
                reps,
                weight,
                rest_seconds,
                exercise_order
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                day_id,
                exercise.name,
                exercise.muscle_group,
                exercise.sets,
                exercise.reps,
                exercise.weight,
                exercise.rest_seconds,
                next_order
            )
        )

        exercise_id = cursor.lastrowid

    return {
        "message": "Exercise added to workout day",
        "id": exercise_id,
        "day_id": day_id,
        "name": exercise.name,
        "muscle_group": exercise.muscle_group,
        "sets": exercise.sets,
        "reps": exercise.reps,
        "weight": exercise.weight,
        "rest_seconds": exercise.rest_seconds,
        "exercise_order": next_order
    }


# Получение всех упражнений выбранного тренировочного дня
@router.get("/days/{day_id}/exercises")
def get_workout_exercises(
    day_id: int,
    current_user: dict = Depends(get_current_user)
):
    with get_connection() as connection:

        # Проверяем, существует ли день и принадлежит ли он текущему пользователю
        day = connection.execute(
            """
            SELECT workout_days.id
            FROM workout_days
            JOIN workout_programs
                ON workout_programs.id = workout_days.program_id
            WHERE workout_days.id = ?
              AND workout_programs.user_id = ?
            """,
            (day_id, current_user["id"])
        ).fetchone()

        # Если день не найден или принадлежит другому пользователю — возвращаем ошибку
        if day is None:
            raise HTTPException(
                status_code=404,
                detail="Workout day not found"
            )

        # Получаем упражнения и их настройки
        exercises = connection.execute(
            """
            SELECT
                id,
                name,
                muscle_group,
                sets,
                reps,
                weight,
                rest_seconds,
                exercise_order
            FROM workout_exercises
            WHERE day_id = ?
            ORDER BY exercise_order, id
            """,
            (day_id,)
        ).fetchall()

    # Возвращаем список упражнений в формате JSON
    return [dict(exercise) for exercise in exercises]


# Модель данных для изменения параметров упражнения
class WorkoutExerciseUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    muscle_group: MuscleGroup | None = None
    sets: int | None = Field(default=None, ge=1, le=20)
    reps: str | None = Field(default=None, max_length=20)
    weight: float | None = Field(default=None, ge=0)
    rest_seconds: int | None = Field(default=None, ge=0, le=600)
    exercise_order: int | None = Field(default=None, ge=1)


# Изменение параметров существующего упражнения
@router.patch("/exercises/{exercise_id}")
def update_workout_exercise(
    exercise_id: int,
    exercise: WorkoutExerciseUpdate,
    current_user: dict = Depends(get_current_user)
):
    # Получаем только те поля, которые пользователь передал
    update_data = exercise.model_dump(exclude_unset=True)

    # Не позволяем обнулять обязательные поля.
    # Вес можно оставить пустым (None), чтобы очистить его.
    update_data = {
        field: value
        for field, value in update_data.items()
        if value is not None or field == "weight"
    }

    # Проверяем, что пользователь действительно передал хотя бы одно поле
    if not update_data:
        raise HTTPException(
            status_code=400,
            detail="No data provided for update"
        )

    with get_connection() as connection:

        # Проверяем, что упражнение принадлежит текущему пользователю
        existing_exercise = connection.execute(
            """
            SELECT workout_exercises.id
            FROM workout_exercises
            JOIN workout_days
                ON workout_days.id = workout_exercises.day_id
            JOIN workout_programs
                ON workout_programs.id = workout_days.program_id
            WHERE workout_exercises.id = ?
              AND workout_programs.user_id = ?
            """,
            (exercise_id, current_user["id"])
        ).fetchone()

        # Если упражнение не найдено — возвращаем ошибку
        if existing_exercise is None:
            raise HTTPException(
                status_code=404,
                detail="Exercise not found"
            )

        # Формируем список полей для обновления
        allowed_fields = {
            "name",
            "muscle_group",
            "sets",
            "reps",
            "weight",
            "rest_seconds",
            "exercise_order"
        }

        # Обновляем только разрешённые поля
        fields = [
            field for field in update_data
            if field in allowed_fields
        ]

        # Создаём SQL-запрос для обновления упражнения
        set_clause = ", ".join(
            f"{field} = ?" for field in fields
        )

        values = [update_data[field] for field in fields]
        values.append(exercise_id)

        connection.execute(
            f"""
            UPDATE workout_exercises
            SET {set_clause}
            WHERE id = ?
            """,
            values
        )

        # Получаем обновлённые данные упражнения
        updated_exercise = connection.execute(
            """
            SELECT
                id,
                name,
                muscle_group,
                sets,
                reps,
                weight,
                rest_seconds,
                exercise_order
            FROM workout_exercises
            WHERE id = ?
            """,
            (exercise_id,)
        ).fetchone()

    # Возвращаем обновлённое упражнение
    return dict(updated_exercise)


# Удаление упражнения из тренировочной программы
@router.delete("/exercises/{exercise_id}")
def delete_workout_exercise(
    exercise_id: int,
    current_user: dict = Depends(get_current_user)
):
    with get_connection() as connection:

        # Проверяем, что упражнение существует
        # и принадлежит текущему пользователю
        existing_exercise = connection.execute(
            """
            SELECT workout_exercises.id
            FROM workout_exercises
            JOIN workout_days
                ON workout_days.id = workout_exercises.day_id
            JOIN workout_programs
                ON workout_programs.id = workout_days.program_id
            WHERE workout_exercises.id = ?
              AND workout_programs.user_id = ?
            """,
            (exercise_id, current_user["id"])
        ).fetchone()

        # Если упражнение не найдено — возвращаем ошибку
        if existing_exercise is None:
            raise HTTPException(
                status_code=404,
                detail="Exercise not found"
            )

        # Сохраняем историю, отвязывая её от исходного упражнения
        # Название, вес, подходы и повторения остаются в истории
        connection.execute(
            """
            UPDATE workout_session_exercises
            SET workout_exercise_id = NULL
            WHERE workout_exercise_id = ?
            """,
            (exercise_id,)
        )

        # Удаляем исходное упражнение из программы
        connection.execute(
            """
            DELETE FROM workout_exercises
            WHERE id = ?
            """,
            (exercise_id,)
        )

        return "Exercise deleted successfully"


# Получение всех тренировочных дней программы
@router.get("/programs/{program_id}/days")
def get_workout_days(
    program_id: int,
    current_user: dict = Depends(get_current_user)
):
    with get_connection() as connection:

        # Проверяем, что программа существует и принадлежит пользователю
        program = connection.execute(
            """
            SELECT id
            FROM workout_programs
            WHERE id = ? AND user_id = ?
            """,
            (program_id, current_user["id"])
        ).fetchone()

        # Если программа не найдена — возвращаем ошибку
        if program is None:
            raise HTTPException(
                status_code=404,
                detail="Workout program not found"
            )

        # Получаем все тренировочные дни программы
        days = connection.execute(
            """
            SELECT id, name, day_order
            FROM workout_days
            WHERE program_id = ?
            ORDER BY day_order, id
            """,
            (program_id,)
        ).fetchall()

    # Преобразуем записи базы данных в список JSON-объектов
    return [dict(day) for day in days]


# Модель данных для изменения тренировочного дня
class WorkoutDayUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    day_order: int | None = Field(default=None, ge=1)


# Редактирование тренировочного дня
@router.patch("/days/{day_id}")
def update_workout_day(
    day_id: int,
    day: WorkoutDayUpdate,
    current_user: dict = Depends(get_current_user)
):
    # Получаем только те поля, которые пользователь хочет изменить
    update_data = day.model_dump(exclude_unset=True)

    # Не позволяем обнулять обязательные поля
    update_data = {
        field: value
        for field, value in update_data.items()
        if value is not None
    }

    # Проверяем, что после фильтрации остались данные для изменения
    if not update_data:
        raise HTTPException(
            status_code=400,
            detail="No data provided for update"
        )

    with get_connection() as connection:

        # Проверяем, что день принадлежит программе текущего пользователя
        existing_day = connection.execute(
            """
            SELECT workout_days.id
            FROM workout_days
            JOIN workout_programs
                ON workout_programs.id = workout_days.program_id
            WHERE workout_days.id = ?
              AND workout_programs.user_id = ?
            """,
            (day_id, current_user["id"])
        ).fetchone()

        # Если день не найден — возвращаем ошибку
        if existing_day is None:
            raise HTTPException(
                status_code=404,
                detail="Workout day not found"
            )

        # Разрешаем изменять только название и порядок дня
        allowed_fields = {"name", "day_order"}

        # Выбираем переданные разрешённые поля
        fields = [
            field for field in update_data
            if field in allowed_fields
        ]

        # Формируем SQL-команду для обновления
        set_clause = ", ".join(
            f"{field} = ?" for field in fields
        )

        # Подготавливаем значения для обновления
        values = [update_data[field] for field in fields]
        values.append(day_id)

        # Сохраняем изменения в базе данных
        connection.execute(
            f"""
            UPDATE workout_days
            SET {set_clause}
            WHERE id = ?
            """,
            values
        )

        # Получаем обновлённый тренировочный день
        updated_day = connection.execute(
            """
            SELECT id, name, day_order
            FROM workout_days
            WHERE id = ?
            """,
            (day_id,)
        ).fetchone()

    # Возвращаем обновлённые данные
    return dict(updated_day)


# Удаление тренировочного дня
@router.delete("/days/{day_id}")
def delete_workout_day(
    day_id: int,
    current_user: dict = Depends(get_current_user)
):
    with get_connection() as connection:

        # Проверяем, что тренировочный день принадлежит пользователю
        existing_day = connection.execute(
            """
            SELECT workout_days.id
            FROM workout_days
            JOIN workout_programs
                ON workout_programs.id = workout_days.program_id
            WHERE workout_days.id = ?
              AND workout_programs.user_id = ?
            """,
            (day_id, current_user["id"])
        ).fetchone()

        # Если день не найден — возвращаем ошибку
        if existing_day is None:
            raise HTTPException(
                status_code=404,
                detail="Workout day not found"
            )

        # Удаляем тренировочный день
        # Связанные упражнения удалятся автоматически благодаря ON DELETE CASCADE
        connection.execute(
            """
            DELETE FROM workout_days
            WHERE id = ?
            """,
            (day_id,)
        )

    # Возвращаем сообщение об успешном удалении
    return {
        "message": "Workout day deleted successfully",
        "day_id": day_id
    }


# Модель данных для изменения тренировочной программы
class WorkoutProgramUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = None


# Редактирование тренировочной программы
@router.patch("/programs/{program_id}")
def update_workout_program(
    program_id: int,
    program: WorkoutProgramUpdate,
    current_user: dict = Depends(get_current_user)
):
    # Получаем только поля, которые пользователь хочет изменить
    update_data = program.model_dump(exclude_unset=True)

    # Не позволяем обнулять обязательное название программы.
    # Описание может быть пустым (None).
    update_data = {
        field: value
        for field, value in update_data.items()
        if value is not None or field == "description"
    }

    # Проверяем, что после фильтрации остались данные для изменения
    if not update_data:
        raise HTTPException(
            status_code=400,
            detail="No data provided for update"
        )

    with get_connection() as connection:

        # Проверяем, что программа принадлежит текущему пользователю
        existing_program = connection.execute(
            """
            SELECT id
            FROM workout_programs
            WHERE id = ? AND user_id = ?
            """,
            (program_id, current_user["id"])
        ).fetchone()

        # Если программа не найдена — возвращаем ошибку
        if existing_program is None:
            raise HTTPException(
                status_code=404,
                detail="Workout program not found"
            )

        # Разрешаем изменять только название и описание
        allowed_fields = {"name", "description"}

        # Выбираем разрешённые поля
        fields = [
            field for field in update_data
            if field in allowed_fields
        ]

        # Формируем SQL-команду для обновления
        set_clause = ", ".join(
            f"{field} = ?" for field in fields
        )

        # Подготавливаем значения для обновления
        values = [update_data[field] for field in fields]
        values.extend([program_id, current_user["id"]])

        # Сохраняем изменения в базе данных
        connection.execute(
            f"""
            UPDATE workout_programs
            SET {set_clause}
            WHERE id = ? AND user_id = ?
            """,
            values
        )

        # Получаем обновлённую программу
        updated_program = connection.execute(
            """
            SELECT id, name, description, created_at
            FROM workout_programs
            WHERE id = ? AND user_id = ?
            """,
            (program_id, current_user["id"])
        ).fetchone()

    # Возвращаем обновлённые данные программы
    return dict(updated_program)


# Удаление тренировочной программы
@router.delete("/programs/{program_id}")
def delete_workout_program(
    program_id: int,
    current_user: dict = Depends(get_current_user)
):
    with get_connection() as connection:

        # Проверяем, что программа принадлежит текущему пользователю
        existing_program = connection.execute(
            """
            SELECT id
            FROM workout_programs
            WHERE id = ? AND user_id = ?
            """,
            (program_id, current_user["id"])
        ).fetchone()

        # Если программа не найдена — возвращаем ошибку
        if existing_program is None:
            raise HTTPException(
                status_code=404,
                detail="Workout program not found"
            )

        # Удаляем программу
        # Связанные дни и упражнения также удалятся благодаря ON DELETE CASCADE
        connection.execute(
            """
            DELETE FROM workout_programs
            WHERE id = ? AND user_id = ?
            """,
            (program_id, current_user["id"])
        )

    # Возвращаем сообщение об успешном удалении
    return {
        "message": "Workout program deleted successfully",
        "program_id": program_id
    }
