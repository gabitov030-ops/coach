# Импортируем инструменты FastAPI.
import sqlite3
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query

# Импортируем BaseModel для описания входящих данных.
from pydantic import BaseModel

# Подключаем базу данных.
from training.database import get_connection

# Подключаем авторизацию пользователя.
from training.auth import get_current_user

# Общие функции создания таблиц календаря и питания.
from training.schema import (
    ensure_nutrition_tables,
    ensure_workout_calendar_table,
)

# Помощники расширенного питания: штрихкоды и рецепты.
from training.nutrition import (
    calculate_portion,
    load_recipe,
    normalize_barcode,
)


# Создаём маршрутизатор истории тренировок.
router = APIRouter()


# ============================================
# МОДЕЛИ ДАННЫХ
# ============================================

# Данные, необходимые для запуска тренировки.
class WorkoutSessionCreate(BaseModel):
    program_id: int
    day_id: int


# Данные для сохранения незавершённого подхода.
class WorkoutSetDraft(BaseModel):
    weight: float | None = None
    reps: int | None = None


# Вспомогательная функция форматирования времени.
def format_duration(duration_seconds: int) -> str:
    duration_seconds = max(0, duration_seconds or 0)

    hours = duration_seconds // 3600
    minutes = (duration_seconds % 3600) // 60
    seconds = duration_seconds % 60

    return f"{hours:02d}:{minutes:02d}:{seconds:02d}"


# ============================================
# 1. ЗАПУСК ТРЕНИРОВКИ
# ============================================

@router.post("/sessions/start")
def start_workout_session(
    session_data: WorkoutSessionCreate,
    current_user: dict = Depends(get_current_user)
):
    user_id = current_user["id"]

    with get_connection() as connection:

        # Проверяем, нет ли у пользователя активной тренировки.
        active_session = connection.execute(
            """
            SELECT id
            FROM workout_sessions
            WHERE user_id = ? AND status = 'active'
            LIMIT 1
            """,
            (user_id,)
        ).fetchone()

        if active_session is not None:
            raise HTTPException(
                status_code=400,
                detail="You already have an active workout session"
            )

        # Проверяем принадлежность программы пользователю.
        program = connection.execute(
            """
            SELECT id FROM workout_programs
            WHERE id = ? AND user_id = ?
            """,
            (session_data.program_id, user_id)
        ).fetchone()

        if program is None:
            raise HTTPException(
                status_code=404,
                detail="Workout program not found"
            )

        # Проверяем принадлежность дня программе.
        day = connection.execute(
            """
            SELECT id FROM workout_days
            WHERE id = ? AND program_id = ?
            """,
            (session_data.day_id, session_data.program_id)
        ).fetchone()

        if day is None:
            raise HTTPException(
                status_code=404,
                detail="Workout day not found"
            )

        # Получаем упражнения выбранного дня вместе с мышечными группами.
        exercises = connection.execute(
            """
            SELECT
                id,
                name,
                muscle_group,
                exercise_order,
                sets,
                reps,
                weight,
                rest_seconds
            FROM workout_exercises
            WHERE day_id = ?
            ORDER BY exercise_order
            """,
            (session_data.day_id,)
        ).fetchall()

        if not exercises:
            raise HTTPException(
                status_code=400,
                detail="This workout day has no exercises"
            )

        # Создаём тренировочную сессию.
        cursor = connection.execute(
            """
            INSERT INTO workout_sessions (
                user_id,
                program_id,
                day_id,
                status
            )
            VALUES (?, ?, ?, 'active')
            """,
            (
                user_id,
                session_data.program_id,
                session_data.day_id
            )
        )

        session_id = cursor.lastrowid

        # Копируем упражнения и их мышечные группы в историю тренировки.
        # Это сохраняет категорию даже после редактирования программы.
        for exercise in exercises:

            exercise_cursor = connection.execute(
                """
                INSERT INTO workout_session_exercises (
                    session_id,
                    workout_exercise_id,
                    name,
                    muscle_group,
                    exercise_order,
                    planned_sets,
                    planned_reps,
                    planned_weight,
                    rest_seconds
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    session_id,
                    exercise["id"],
                    exercise["name"],
                    exercise["muscle_group"] or "other",
                    exercise["exercise_order"],
                    exercise["sets"],
                    exercise["reps"],
                    exercise["weight"],
                    exercise["rest_seconds"]
                )
            )

            session_exercise_id = exercise_cursor.lastrowid

            # Создаём отдельные подходы для упражнения.
            for set_number in range(1, exercise["sets"] + 1):
                connection.execute(
                    """
                    INSERT INTO workout_sets (
                        session_exercise_id,
                        set_number,
                        weight,
                        is_completed
                    )
                    VALUES (?, ?, ?, 0)
                    """,
                    (
                        session_exercise_id,
                        set_number,
                        exercise["weight"]
                    )
                )

        return {
            "message": "Workout started successfully",
            "session_id": session_id,
            "status": "active"
        }


# ============================================
# 2. ПОСЛЕДНИЕ ЗАВЕРШЁННЫЕ ТРЕНИРОВКИ
# ============================================

# Этот маршрут должен находиться выше /sessions/{session_id:int}.
@router.get("/sessions/recent")
def get_recent_workout_sessions(
    limit: int = Query(default=5, ge=1, le=20),
    current_user: dict = Depends(get_current_user)
):
    user_id = current_user["id"]

    with get_connection() as connection:

        sessions = connection.execute(
            """
            SELECT
                ws.id,
                ws.program_id,
                ws.day_id,
                ws.started_at,
                ws.finished_at,
                ws.status,

                wp.name AS program_name,
                wd.name AS day_name,

                CAST(
                    (julianday(ws.finished_at) -
                     julianday(ws.started_at)) * 86400
                    AS INTEGER
                ) AS duration_seconds,

                (
                    SELECT COUNT(*)
                    FROM workout_session_exercises wse
                    WHERE wse.session_id = ws.id
                ) AS exercise_count,

                (
                    SELECT COUNT(*)
                    FROM workout_sets wset
                    JOIN workout_session_exercises wse
                        ON wset.session_exercise_id = wse.id
                    WHERE wse.session_id = ws.id
                      AND wset.is_completed = 1
                ) AS completed_sets

            FROM workout_sessions ws

            LEFT JOIN workout_programs wp
                ON ws.program_id = wp.id

            LEFT JOIN workout_days wd
                ON ws.day_id = wd.id

            WHERE ws.user_id = ?
              AND ws.status = 'completed'

            ORDER BY ws.finished_at DESC
            LIMIT ?
            """,
            (user_id, limit)
        ).fetchall()

        history = []

        for session in sessions:

            exercises = connection.execute(
                """
                SELECT name
                FROM workout_session_exercises
                WHERE session_id = ?
                ORDER BY exercise_order, id
                """,
                (session["id"],)
            ).fetchall()

            duration = max(
                0,
                session["duration_seconds"] or 0
            )

            history.append({
                "id": session["id"],
                "program_id": session["program_id"],
                "day_id": session["day_id"],
                "program_name": session["program_name"],
                "day_name": session["day_name"],
                "started_at": session["started_at"],
                "finished_at": session["finished_at"],
                "status": session["status"],
                "duration_seconds": duration,
                "duration_formatted": format_duration(duration),
                "exercise_count": session["exercise_count"],
                "completed_sets": session["completed_sets"],
                "exercises": [
                    exercise["name"]
                    for exercise in exercises
                ]
            })

        return history


# ============================================
# 3. ПОЛУЧЕНИЕ КОНКРЕТНОЙ ТРЕНИРОВКИ
# ============================================

# Возвращаем незавершённую тренировку пользователя или null.
@router.get("/sessions/active")
def get_active_workout_session(
    current_user: dict = Depends(get_current_user)
):
    user_id = current_user["id"]

    with get_connection() as connection:
        session = connection.execute(
            """
            SELECT
                ws.id,
                ws.program_id,
                ws.day_id,
                ws.started_at,
                ws.finished_at,
                ws.status,

                wp.name AS program_name,
                wd.name AS day_name,

                CAST(
                    (julianday(COALESCE(ws.finished_at, CURRENT_TIMESTAMP)) -
                     julianday(ws.started_at)) * 86400
                    AS INTEGER
                ) AS duration_seconds,

                (
                    SELECT COUNT(*)
                    FROM workout_session_exercises wse
                    WHERE wse.session_id = ws.id
                ) AS exercise_count,

                (
                    SELECT COUNT(*)
                    FROM workout_sets wset
                    JOIN workout_session_exercises wse
                        ON wset.session_exercise_id = wse.id
                    WHERE wse.session_id = ws.id
                      AND wset.is_completed = 1
                ) AS completed_sets

            FROM workout_sessions ws

            LEFT JOIN workout_programs wp
                ON ws.program_id = wp.id

            LEFT JOIN workout_days wd
                ON ws.day_id = wd.id

            WHERE ws.user_id = ?
              AND ws.status = 'active'

            ORDER BY ws.started_at DESC
            LIMIT 1
            """,
            (user_id,)
        ).fetchone()

    if session is None:
        return None

    result = dict(session)
    duration = max(0, result["duration_seconds"] or 0)
    result["duration_seconds"] = duration
    result["duration_formatted"] = format_duration(duration)

    return result


@router.get("/sessions/{session_id:int}")
def get_workout_session(
    session_id: int,
    current_user: dict = Depends(get_current_user)
):
    user_id = current_user["id"]

    with get_connection() as connection:

        # Проверяем принадлежность тренировки пользователю.
        session = connection.execute(
            """
            SELECT
                ws.id,
                ws.program_id,
                ws.day_id,
                ws.started_at,
                ws.finished_at,
                ws.status,
                wp.name AS program_name,
                wd.name AS day_name,
                CAST(
                    (julianday(
                        COALESCE(ws.finished_at, CURRENT_TIMESTAMP)
                    ) - julianday(ws.started_at)) * 86400
                    AS INTEGER
                ) AS duration_seconds
            FROM workout_sessions ws
            LEFT JOIN workout_programs wp
                ON wp.id = ws.program_id
            LEFT JOIN workout_days wd
                ON wd.id = ws.day_id
            WHERE ws.id = ? AND ws.user_id = ?
            """,
            (session_id, user_id)
        ).fetchone()

        if session is None:
            raise HTTPException(
                status_code=404,
                detail="Workout session not found"
            )

        # Получаем упражнения тренировки и сохранённые мышечные группы.
        exercises = connection.execute(
            """
            SELECT
                id,
                name,
                muscle_group,
                exercise_order,
                planned_sets,
                planned_reps,
                planned_weight,
                rest_seconds
            FROM workout_session_exercises
            WHERE session_id = ?
            ORDER BY exercise_order, id
            """,
            (session_id,)
        ).fetchall()

        exercise_list = []

        for exercise in exercises:

            # Получаем подходы вместе с фактическими значениями.
            # Незавершённые подходы тоже могут содержать черновые данные.
            sets = connection.execute(
                """
                SELECT
                    id,
                    set_number,
                    weight,
                    reps,
                    is_completed
                FROM workout_sets
                WHERE session_exercise_id = ?
                ORDER BY set_number
                """,
                (exercise["id"],)
            ).fetchall()

            exercise_list.append({
                "id": exercise["id"],
                "name": exercise["name"],
                "muscle_group": exercise["muscle_group"] or "other",
                "exercise_order": exercise["exercise_order"],
                "planned_sets": exercise["planned_sets"],
                "planned_reps": exercise["planned_reps"],
                "planned_weight": exercise["planned_weight"],
                "rest_seconds": exercise["rest_seconds"],
                "sets": [dict(item) for item in sets]
            })

        return {
            "session": dict(session),
            "exercises": exercise_list
        }


# ============================================
# 4. СОХРАНЕНИЕ ЧЕРНОВИКА ПОДХОДА
# ============================================

@router.patch("/sets/{set_id}/draft")
def save_workout_set_draft(
    set_id: int,
    draft: WorkoutSetDraft,
    current_user: dict = Depends(get_current_user)
):
    user_id = current_user["id"]

    if draft.weight is not None and draft.weight < 0:
        raise HTTPException(
            status_code=422,
            detail="Weight cannot be negative"
        )

    if draft.reps is not None and draft.reps < 1:
        raise HTTPException(
            status_code=422,
            detail="Repetitions must be at least 1"
        )

    with get_connection() as connection:

        workout_set = connection.execute(
            """
            SELECT
                workout_sets.id,
                workout_sets.is_completed
            FROM workout_sets
            JOIN workout_session_exercises
                ON workout_sets.session_exercise_id =
                   workout_session_exercises.id
            JOIN workout_sessions
                ON workout_session_exercises.session_id =
                   workout_sessions.id
            WHERE workout_sets.id = ?
              AND workout_sessions.user_id = ?
              AND workout_sessions.status = 'active'
            """,
            (set_id, user_id)
        ).fetchone()

        if workout_set is None:
            raise HTTPException(
                status_code=404,
                detail="Workout set not found"
            )

        if workout_set["is_completed"]:
            raise HTTPException(
                status_code=409,
                detail="Workout set is already completed"
            )

        connection.execute(
            """
            UPDATE workout_sets
            SET
                weight = ?,
                reps = ?
            WHERE id = ?
              AND is_completed = 0
            """,
            (
                draft.weight,
                draft.reps,
                set_id
            )
        )

        return {
            "message": "Workout draft saved",
            "set_id": set_id,
            "weight": draft.weight,
            "reps": draft.reps,
            "is_completed": False
        }


# ============================================
# 5. ОТМЕТКА ВЫПОЛНЕННОГО ПОДХОДА
# ============================================

@router.patch("/sets/{set_id}/complete")
def complete_workout_set(
    set_id: int,
    weight: float = Query(ge=0),
    reps: int = Query(ge=1),
    current_user: dict = Depends(get_current_user)
):
    user_id = current_user["id"]

    with get_connection() as connection:

        workout_set = connection.execute(
            """
            SELECT workout_sets.id
            FROM workout_sets
            JOIN workout_session_exercises
                ON workout_sets.session_exercise_id =
                   workout_session_exercises.id
            JOIN workout_sessions
                ON workout_session_exercises.session_id =
                   workout_sessions.id
            WHERE workout_sets.id = ?
              AND workout_sessions.user_id = ?
              AND workout_sessions.status = 'active'
            """,
            (set_id, user_id)
        ).fetchone()

        if workout_set is None:
            raise HTTPException(
                status_code=404,
                detail="Workout set not found"
            )

        connection.execute(
            """
            UPDATE workout_sets
            SET
                weight = ?,
                reps = ?,
                is_completed = 1
            WHERE id = ?
            """,
            (weight, reps, set_id)
        )

        return {
            "message": "Workout set completed successfully",
            "set_id": set_id,
            "weight": weight,
            "reps": reps,
            "is_completed": True
        }


# ============================================
# 6. ЗАВЕРШЕНИЕ ТРЕНИРОВКИ
# ============================================

@router.patch("/sessions/{session_id}/finish")
def finish_workout_session(
    session_id: int,
    current_user: dict = Depends(get_current_user)
):
    user_id = current_user["id"]

    with get_connection() as connection:

        cursor = connection.execute(
            """
            UPDATE workout_sessions
            SET
                status = 'completed',
                finished_at = CURRENT_TIMESTAMP
            WHERE id = ?
              AND user_id = ?
              AND status = 'active'
            """,
            (session_id, user_id)
        )

        if cursor.rowcount == 0:
            raise HTTPException(
                status_code=404,
                detail="Active workout session not found"
            )

        session = connection.execute(
            """
            SELECT
                started_at,
                finished_at,
                CAST(
                    (julianday(finished_at) -
                     julianday(started_at)) * 86400
                    AS INTEGER
                ) AS duration_seconds
            FROM workout_sessions
            WHERE id = ? AND user_id = ?
            """,
            (session_id, user_id)
        ).fetchone()

        duration_seconds = max(
            0,
            session["duration_seconds"] or 0
        )

        return {
            "message": "Workout finished successfully",
            "session_id": session_id,
            "status": "completed",
            "started_at": session["started_at"],
            "finished_at": session["finished_at"],
            "duration_seconds": duration_seconds,
            "duration_formatted": format_duration(duration_seconds)
        }


# ============================================
# 7. ПОЛУЧЕНИЕ ИСТОРИИ ТРЕНИРОВОК
# ============================================

@router.get("/sessions")
def get_workout_history(
    date_from: str | None = Query(
        default=None,
        description="Начальная дата: YYYY-MM-DD"
    ),
    date_to: str | None = Query(
        default=None,
        description="Конечная дата: YYYY-MM-DD"
    ),
    current_user: dict = Depends(get_current_user)
):
    user_id = current_user["id"]

    # Проверяем формат дат.
    for date_value in (date_from, date_to):
        if date_value is not None:
            try:
                datetime.strptime(date_value, "%Y-%m-%d")
            except ValueError:
                raise HTTPException(
                    status_code=400,
                    detail="Invalid date format. Use YYYY-MM-DD"
                )

    # Проверяем последовательность дат.
    if date_from and date_to and date_from > date_to:
        raise HTTPException(
            status_code=400,
            detail="date_from cannot be later than date_to"
        )

    with get_connection() as connection:

        query = """
            SELECT
                session.id,
                session.program_id,
                session.day_id,
                session.started_at,
                session.finished_at,
                session.status,
                program.name AS program_name,
                day.name AS day_name,
                CAST(
                    (julianday(
                        COALESCE(session.finished_at, CURRENT_TIMESTAMP)
                    ) - julianday(session.started_at)) * 86400
                    AS INTEGER
                ) AS duration_seconds
            FROM workout_sessions AS session
            LEFT JOIN workout_programs AS program
                ON program.id = session.program_id
            LEFT JOIN workout_days AS day
                ON day.id = session.day_id
            WHERE session.user_id = ?
        """

        params = [user_id]

        if date_from:
            query += " AND date(session.started_at) >= date(?)"
            params.append(date_from)

        if date_to:
            query += " AND date(session.started_at) <= date(?)"
            params.append(date_to)

        query += " ORDER BY session.started_at DESC"

        sessions = connection.execute(
            query,
            params
        ).fetchall()

        history = []

        for session in sessions:

            duration = max(
                0,
                session["duration_seconds"] or 0
            )

            history.append({
                "id": session["id"],
                "program_id": session["program_id"],
                "day_id": session["day_id"],
                "program_name": session["program_name"],
                "day_name": session["day_name"],
                "started_at": session["started_at"],
                "finished_at": session["finished_at"],
                "status": session["status"],
                "duration_seconds": duration,
                "duration_formatted": format_duration(duration)
            })

        return history

# ============================================
# 8. КАЛЕНДАРЬ ТРЕНИРОВОК
# ============================================


# Данные для создания запланированной тренировки.
class WorkoutCalendarEventCreate(BaseModel):
    program_id: int
    day_id: int
    scheduled_date: str
    note: str = ""


# Данные для изменения запланированной тренировки.
# Все поля необязательны: можно изменить только дату, заметку или часть данных.
class WorkoutCalendarEventUpdate(BaseModel):
    program_id: int | None = None
    day_id: int | None = None
    scheduled_date: str | None = None
    note: str | None = None


# Проверяем дату в формате YYYY-MM-DD.
def validate_calendar_date(date_value: str):
    try:
        datetime.strptime(date_value, "%Y-%m-%d")
    except (TypeError, ValueError):
        raise HTTPException(
            status_code=422,
            detail="Date must be in YYYY-MM-DD format"
        )


# Получаем запланированные тренировки за выбранный период.
@router.get("/calendar/events")
def get_workout_calendar_events(
    date_from: str = Query(..., description="Начальная дата: YYYY-MM-DD"),
    date_to: str = Query(..., description="Конечная дата: YYYY-MM-DD"),
    current_user: dict = Depends(get_current_user)
):
    validate_calendar_date(date_from)
    validate_calendar_date(date_to)

    if date_from > date_to:
        raise HTTPException(
            status_code=422,
            detail="date_from cannot be later than date_to"
        )

    with get_connection() as connection:
        ensure_workout_calendar_table(connection)

        events = connection.execute(
            """
            SELECT
                event.id,
                event.program_id,
                event.day_id,
                event.scheduled_date,
                event.note,
                event.created_at,
                program.name AS program_name,
                day.name AS day_name,
                CASE WHEN EXISTS (
                    SELECT 1
                    FROM workout_sessions AS session
                    WHERE session.user_id = event.user_id
                      AND session.program_id = event.program_id
                      AND session.day_id = event.day_id
                      AND date(session.started_at) = date(event.scheduled_date)
                      AND session.status = 'completed'
                ) THEN 1 ELSE 0 END AS is_completed
            FROM workout_calendar_events AS event
            LEFT JOIN workout_programs AS program
                ON program.id = event.program_id
               AND program.user_id = event.user_id
            LEFT JOIN workout_days AS day
                ON day.id = event.day_id
               AND day.program_id = event.program_id
            WHERE event.user_id = ?
              AND event.scheduled_date >= ?
              AND event.scheduled_date <= ?
            ORDER BY event.scheduled_date, event.id
            """,
            (current_user["id"], date_from, date_to)
        ).fetchall()

    return [dict(event) for event in events]


# Создаём новое запланированное занятие.
@router.post("/calendar/events")
def create_workout_calendar_event(
    event: WorkoutCalendarEventCreate,
    current_user: dict = Depends(get_current_user)
):
    validate_calendar_date(event.scheduled_date)

    note = event.note.strip()
    if len(note) > 300:
        raise HTTPException(
            status_code=422,
            detail="Note must contain no more than 300 characters"
        )

    with get_connection() as connection:
        ensure_workout_calendar_table(connection)

        # Проверяем, что выбранный тренировочный день принадлежит программе пользователя.
        day = connection.execute(
            """
            SELECT
                workout_days.id,
                workout_programs.id AS program_id
            FROM workout_days
            JOIN workout_programs
                ON workout_programs.id = workout_days.program_id
            WHERE workout_days.id = ?
              AND workout_programs.id = ?
              AND workout_programs.user_id = ?
            """,
            (event.day_id, event.program_id, current_user["id"])
        ).fetchone()

        if day is None:
            raise HTTPException(
                status_code=404,
                detail="Workout day not found"
            )

        cursor = connection.execute(
            """
            INSERT INTO workout_calendar_events (
                user_id,
                program_id,
                day_id,
                scheduled_date,
                note
            )
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                current_user["id"],
                event.program_id,
                event.day_id,
                event.scheduled_date,
                note
            )
        )

        event_id = cursor.lastrowid

        saved_event = connection.execute(
            """
            SELECT
                event.id,
                event.program_id,
                event.day_id,
                event.scheduled_date,
                event.note,
                event.created_at,
                program.name AS program_name,
                day.name AS day_name,
                0 AS is_completed
            FROM workout_calendar_events AS event
            JOIN workout_programs AS program
                ON program.id = event.program_id
               AND program.user_id = event.user_id
            JOIN workout_days AS day
                ON day.id = event.day_id
               AND day.program_id = event.program_id
            WHERE event.id = ?
              AND event.user_id = ?
            """,
            (event_id, current_user["id"])
        ).fetchone()

    return dict(saved_event)


# Изменяем существующее запланированное занятие или переносим его на другую дату.
@router.patch("/calendar/events/{event_id}")
def update_workout_calendar_event(
    event_id: int,
    event: WorkoutCalendarEventUpdate,
    current_user: dict = Depends(get_current_user)
):
    updates = event.model_dump(exclude_unset=True)
    if not updates:
        raise HTTPException(status_code=422, detail="No fields to update")

    with get_connection() as connection:
        ensure_workout_calendar_table(connection)

        existing = connection.execute(
            """
            SELECT id, program_id, day_id, scheduled_date, note
            FROM workout_calendar_events
            WHERE id = ? AND user_id = ?
            """,
            (event_id, current_user["id"])
        ).fetchone()

        if existing is None:
            raise HTTPException(status_code=404, detail="Calendar event not found")

        program_id = updates.get("program_id", existing["program_id"])
        day_id = updates.get("day_id", existing["day_id"])
        scheduled_date = updates.get("scheduled_date", existing["scheduled_date"])
        note = updates.get("note", existing["note"])

        if program_id is None or day_id is None or scheduled_date is None:
            raise HTTPException(
                status_code=422,
                detail="Program, workout day and date are required"
            )

        validate_calendar_date(scheduled_date)
        note = (note or "").strip()
        if len(note) > 300:
            raise HTTPException(
                status_code=422,
                detail="Note must contain no more than 300 characters"
            )

        # Нельзя привязать занятие к чужой программе или дню другой программы.
        day = connection.execute(
            """
            SELECT workout_days.id
            FROM workout_days
            JOIN workout_programs
                ON workout_programs.id = workout_days.program_id
            WHERE workout_days.id = ?
              AND workout_programs.id = ?
              AND workout_programs.user_id = ?
            """,
            (day_id, program_id, current_user["id"])
        ).fetchone()

        if day is None:
            raise HTTPException(status_code=404, detail="Workout day not found")

        connection.execute(
            """
            UPDATE workout_calendar_events
            SET program_id = ?,
                day_id = ?,
                scheduled_date = ?,
                note = ?
            WHERE id = ? AND user_id = ?
            """,
            (
                program_id,
                day_id,
                scheduled_date,
                note,
                event_id,
                current_user["id"]
            )
        )

        saved_event = connection.execute(
            """
            SELECT
                event.id,
                event.program_id,
                event.day_id,
                event.scheduled_date,
                event.note,
                event.created_at,
                program.name AS program_name,
                day.name AS day_name,
                CASE WHEN EXISTS (
                    SELECT 1
                    FROM workout_sessions AS session
                    WHERE session.user_id = event.user_id
                      AND session.program_id = event.program_id
                      AND session.day_id = event.day_id
                      AND date(session.started_at) = date(event.scheduled_date)
                      AND session.status = 'completed'
                ) THEN 1 ELSE 0 END AS is_completed
            FROM workout_calendar_events AS event
            LEFT JOIN workout_programs AS program
                ON program.id = event.program_id
               AND program.user_id = event.user_id
            LEFT JOIN workout_days AS day
                ON day.id = event.day_id
               AND day.program_id = event.program_id
            WHERE event.id = ? AND event.user_id = ?
            """,
            (event_id, current_user["id"])
        ).fetchone()

    return dict(saved_event)


# Удаляем запланированное занятие, не затрагивая реальную историю тренировок.
@router.delete("/calendar/events/{event_id}")
def delete_workout_calendar_event(
    event_id: int,
    current_user: dict = Depends(get_current_user)
):
    with get_connection() as connection:
        ensure_workout_calendar_table(connection)

        cursor = connection.execute(
            """
            DELETE FROM workout_calendar_events
            WHERE id = ? AND user_id = ?
            """,
            (event_id, current_user["id"])
        )

        if cursor.rowcount == 0:
            raise HTTPException(
                status_code=404,
                detail="Calendar event not found"
            )

    return {
        "message": "Calendar event deleted",
        "id": event_id
    }




# ============================================
# 9. ДНЕВНИК ПИТАНИЯ COACH
# ============================================
# Маршруты используют тот же SQLite и авторизацию, что и тренировки.
# Таблицы создаются при инициализации базы.
# Данные каждого пользователя изолированы по user_id.


# Данные для создания продукта. Все значения указаны на 100 граммов.
class NutritionFoodCreate(BaseModel):
    name: str
    calories: float
    protein: float
    fat: float
    carbs: float
    barcode: str | None = None


# Частичное изменение продукта.
class NutritionFoodUpdate(BaseModel):
    name: str | None = None
    calories: float | None = None
    protein: float | None = None
    fat: float | None = None
    carbs: float | None = None
    barcode: str | None = None


# Дневные цели по калориям, БЖУ и воде.
class NutritionTargetsUpdate(BaseModel):
    calories: float
    protein: float
    fat: float
    carbs: float
    water_goal_ml: float | None = None


# Добавление продукта или рецепта в дневник.
class NutritionEntryCreate(BaseModel):
    food_id: int | None = None
    recipe_id: int | None = None
    amount_g: float
    meal_type: str
    entry_date: str


# Изменение записи дневника.
class NutritionEntryUpdate(BaseModel):
    food_id: int | None = None
    recipe_id: int | None = None
    amount_g: float | None = None
    meal_type: str | None = None
    entry_date: str | None = None


# Допустимые значения приёма пищи.
NUTRITION_MEALS = {"breakfast", "lunch", "dinner", "snack"}


# Проверяем дату и возвращаем её в стандартном формате.
def validate_nutrition_date(date_value: str):
    try:
        datetime.strptime(date_value, "%Y-%m-%d")
    except (TypeError, ValueError):
        raise HTTPException(
            status_code=422,
            detail="Date must be in YYYY-MM-DD format"
        )


# Проверяем состав продукта и приводим числа к безопасному виду.
def validate_nutrition_values(calories, protein, fat, carbs):
    values = {
        "calories": calories,
        "protein": protein,
        "fat": fat,
        "carbs": carbs,
    }

    for field, value in values.items():
        if value is None or value < 0 or value > 10000:
            raise HTTPException(
                status_code=422,
                detail=f"{field} must be between 0 and 10000"
            )


# Получаем собственные цели пользователя или создаём начальные.
def get_or_create_nutrition_targets(connection, user_id: int):
    connection.execute(
        """
        INSERT OR IGNORE INTO nutrition_targets (
            user_id, calories, protein, fat, carbs, water_goal_ml
        ) VALUES (?, 2500, 150, 80, 295, 2000)
        """,
        (user_id,)
    )

    targets = connection.execute(
        """
        SELECT calories, protein, fat, carbs, water_goal_ml, updated_at
        FROM nutrition_targets
        WHERE user_id = ?
        """,
        (user_id,)
    ).fetchone()

    return dict(targets)


# Рассчитываем КБЖУ для массы продукта по значениям на 100 г.
def calculate_nutrition(food, amount_g: float):
    multiplier = amount_g / 100

    return {
        "calories": round(float(food["calories"]) * multiplier, 2),
        "protein": round(float(food["protein"]) * multiplier, 2),
        "fat": round(float(food["fat"]) * multiplier, 2),
        "carbs": round(float(food["carbs"]) * multiplier, 2),
    }


# Проверяем, что продукт принадлежит текущему пользователю.
def get_user_nutrition_food(connection, food_id: int, user_id: int):
    food = connection.execute(
        """
        SELECT id, user_id, name, calories, protein, fat, carbs
        FROM nutrition_foods
        WHERE id = ? AND user_id = ?
        """,
        (food_id, user_id)
    ).fetchone()

    if food is None:
        raise HTTPException(status_code=404, detail="Food not found")

    return food


# Получаем пищевой дневник за выбранную дату.
@router.get("/nutrition/day")
def get_nutrition_day(
    date: str = Query(..., description="Дата: YYYY-MM-DD"),
    current_user: dict = Depends(get_current_user)
):
    validate_nutrition_date(date)
    user_id = current_user["id"]

    with get_connection() as connection:
        ensure_nutrition_tables(connection)
        targets = get_or_create_nutrition_targets(connection, user_id)

        entries = connection.execute(
            """
            SELECT
                id, food_id, recipe_id, entry_date, meal_type, food_name,
                amount_g, calories, protein, fat, carbs, created_at
            FROM nutrition_entries
            WHERE user_id = ? AND entry_date = ?
            ORDER BY
                CASE meal_type
                    WHEN 'breakfast' THEN 1
                    WHEN 'lunch' THEN 2
                    WHEN 'dinner' THEN 3
                    ELSE 4
                END,
                id
            """,
            (user_id, date)
        ).fetchall()

    entry_list = [dict(entry) for entry in entries]
    totals = {
        "calories": round(sum(float(item["calories"]) for item in entry_list), 2),
        "protein": round(sum(float(item["protein"]) for item in entry_list), 2),
        "fat": round(sum(float(item["fat"]) for item in entry_list), 2),
        "carbs": round(sum(float(item["carbs"]) for item in entry_list), 2),
    }

    return {
        "date": date,
        "targets": targets,
        "totals": totals,
        "entries": entry_list,
    }


# Получаем список собственных продуктов пользователя.
@router.get("/nutrition/foods")
def get_nutrition_foods(
    search: str | None = Query(default=None, max_length=100),
    current_user: dict = Depends(get_current_user)
):
    with get_connection() as connection:
        ensure_nutrition_tables(connection)

        # SQLite LIKE/lower не работают с кириллицей,
        # поэтому поиск фильтруем в Python по casefold.
        foods = connection.execute(
            """
            SELECT id, name, calories, protein, fat, carbs, barcode,
                   created_at, updated_at
            FROM nutrition_foods
            WHERE user_id = ?
            ORDER BY name COLLATE NOCASE
            """,
            (current_user["id"],)
        ).fetchall()

    search_text = (search or "").strip().casefold()
    search_digits = "".join(char for char in search_text if char.isdigit())

    result = [dict(food) for food in foods]

    if search_text:
        result = [
            food
            for food in result
            if search_text in food["name"].casefold()
            or (
                food.get("barcode")
                and (
                    search_text in food["barcode"]
                    or (len(search_digits) >= 3 and search_digits in food["barcode"])
                )
            )
        ]

    return result


# Проверяем, что штрихкод ещё не занят другим продуктом пользователя.
def ensure_barcode_is_free(
    connection, user_id: int, barcode: str | None, exclude_food_id: int | None = None
):
    if not barcode:
        return

    duplicate = connection.execute(
        """
        SELECT id FROM nutrition_foods
        WHERE user_id = ? AND barcode = ? AND id != ?
        """,
        (user_id, barcode, exclude_food_id or 0)
    ).fetchone()

    if duplicate is not None:
        raise HTTPException(
            status_code=409,
            detail="Продукт с таким штрихкодом уже есть в библиотеке",
        )


# Добавляем собственный продукт с пищевой ценностью на 100 г.
@router.post("/nutrition/foods")
def create_nutrition_food(
    food: NutritionFoodCreate,
    current_user: dict = Depends(get_current_user)
):
    name = food.name.strip()
    if not name or len(name) > 120:
        raise HTTPException(
            status_code=422,
            detail="Food name must contain 1 to 120 characters"
        )

    validate_nutrition_values(food.calories, food.protein, food.fat, food.carbs)
    barcode = normalize_barcode(food.barcode)

    with get_connection() as connection:
        ensure_nutrition_tables(connection)
        ensure_barcode_is_free(connection, current_user["id"], barcode)

        try:
            cursor = connection.execute(
                """
                INSERT INTO nutrition_foods (
                    user_id, name, calories, protein, fat, carbs, barcode
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    current_user["id"], name,
                    food.calories, food.protein, food.fat, food.carbs, barcode
                )
            )
        except sqlite3.IntegrityError:
            raise HTTPException(
                status_code=409,
                detail="Продукт с таким штрихкодом уже есть в библиотеке",
            )

        food_id = cursor.lastrowid

        saved_food = connection.execute(
            """
            SELECT id, name, calories, protein, fat, carbs, barcode,
                   created_at, updated_at
            FROM nutrition_foods
            WHERE id = ? AND user_id = ?
            """,
            (food_id, current_user["id"])
        ).fetchone()

    return dict(saved_food)


# Обновляем собственный продукт.
@router.patch("/nutrition/foods/{food_id}")
def update_nutrition_food(
    food_id: int,
    food: NutritionFoodUpdate,
    current_user: dict = Depends(get_current_user)
):
    update_data = food.model_dump(exclude_unset=True)

    if not update_data:
        raise HTTPException(status_code=400, detail="No fields to update")

    if "name" in update_data:
        name = (update_data["name"] or "").strip()
        if not name or len(name) > 120:
            raise HTTPException(status_code=422, detail="Invalid food name")
        update_data["name"] = name

    for field in ("calories", "protein", "fat", "carbs"):
        if field in update_data:
            value = update_data[field]
            if value is None or value < 0 or value > 10000:
                raise HTTPException(
                    status_code=422,
                    detail=f"{field} must be between 0 and 10000"
                )

    if "barcode" in update_data:
        update_data["barcode"] = normalize_barcode(update_data["barcode"])

    allowed_fields = {"name", "calories", "protein", "fat", "carbs", "barcode"}
    fields = [field for field in update_data if field in allowed_fields]
    assignments = ", ".join(f"{field} = ?" for field in fields)
    values = [update_data[field] for field in fields]
    values.extend([food_id, current_user["id"]])

    with get_connection() as connection:
        ensure_nutrition_tables(connection)
        existing = connection.execute(
            "SELECT id FROM nutrition_foods WHERE id = ? AND user_id = ?",
            (food_id, current_user["id"])
        ).fetchone()

        if existing is None:
            raise HTTPException(status_code=404, detail="Food not found")

        if "barcode" in update_data:
            ensure_barcode_is_free(
                connection, current_user["id"], update_data["barcode"], food_id
            )

        try:
            connection.execute(
                f"UPDATE nutrition_foods SET {assignments}, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?",
                values
            )
        except sqlite3.IntegrityError:
            raise HTTPException(
                status_code=409,
                detail="Продукт с таким штрихкодом уже есть в библиотеке",
            )

        saved_food = connection.execute(
            """
            SELECT id, name, calories, protein, fat, carbs, barcode,
                   created_at, updated_at
            FROM nutrition_foods
            WHERE id = ? AND user_id = ?
            """,
            (food_id, current_user["id"])
        ).fetchone()

    return dict(saved_food)


# Удаляем продукт из справочника. Записи дневника остаются в истории.
@router.delete("/nutrition/foods/{food_id}")
def delete_nutrition_food(
    food_id: int,
    current_user: dict = Depends(get_current_user)
):
    with get_connection() as connection:
        ensure_nutrition_tables(connection)
        food = connection.execute(
            "SELECT id FROM nutrition_foods WHERE id = ? AND user_id = ?",
            (food_id, current_user["id"])
        ).fetchone()

        if food is None:
            raise HTTPException(status_code=404, detail="Food not found")

        # Исторические записи содержат снимок названия и КБЖУ,
        # поэтому удаление продукта из справочника не удаляет дневник.
        connection.execute(
            "UPDATE nutrition_entries SET food_id = NULL WHERE food_id = ? AND user_id = ?",
            (food_id, current_user["id"])
        )
        # В рецептах и шаблонах приёмов пищи снимок КБЖУ тоже сохраняется,
        # а ссылка на удалённый продукт очищается.
        connection.execute(
            """
            UPDATE nutrition_recipe_items SET food_id = NULL
            WHERE food_id = ?
              AND recipe_id IN (
                  SELECT id FROM nutrition_recipes WHERE user_id = ?
              )
            """,
            (food_id, current_user["id"])
        )
        connection.execute(
            """
            UPDATE nutrition_meal_template_items SET food_id = NULL
            WHERE food_id = ?
              AND template_id IN (
                  SELECT id FROM nutrition_meal_templates WHERE user_id = ?
              )
            """,
            (food_id, current_user["id"])
        )
        connection.execute(
            "DELETE FROM nutrition_foods WHERE id = ? AND user_id = ?",
            (food_id, current_user["id"])
        )

    return {"message": "Food deleted", "id": food_id}


# Сохраняем дневные цели пользователя.
@router.put("/nutrition/targets")
def update_nutrition_targets(
    targets: NutritionTargetsUpdate,
    current_user: dict = Depends(get_current_user)
):
    validate_nutrition_values(
        targets.calories,
        targets.protein,
        targets.fat,
        targets.carbs
    )

    # У целей допускаются более высокие пределы, но не нулевые значения.
    if min(targets.calories, targets.protein, targets.fat, targets.carbs) <= 0:
        raise HTTPException(status_code=422, detail="Targets must be greater than zero")

    if targets.water_goal_ml is not None and (
        targets.water_goal_ml < 100 or targets.water_goal_ml > 10000
    ):
        raise HTTPException(
            status_code=422,
            detail="Цель по воде должна быть от 100 до 10000 мл",
        )

    with get_connection() as connection:
        ensure_nutrition_tables(connection)
        connection.execute(
            """
            INSERT INTO nutrition_targets (
                user_id, calories, protein, fat, carbs, water_goal_ml, updated_at
            ) VALUES (?, ?, ?, ?, ?, COALESCE(?, 2000), CURRENT_TIMESTAMP)
            ON CONFLICT(user_id) DO UPDATE SET
                calories = excluded.calories,
                protein = excluded.protein,
                fat = excluded.fat,
                carbs = excluded.carbs,
                water_goal_ml = COALESCE(?, nutrition_targets.water_goal_ml),
                updated_at = CURRENT_TIMESTAMP
            """,
            (
                current_user["id"], targets.calories, targets.protein,
                targets.fat, targets.carbs,
                targets.water_goal_ml, targets.water_goal_ml,
            )
        )
        saved_targets = get_or_create_nutrition_targets(connection, current_user["id"])

    return saved_targets


# Добавляем продукт или рецепт в дневник выбранного дня.
@router.post("/nutrition/entries")
def create_nutrition_entry(
    entry: NutritionEntryCreate,
    current_user: dict = Depends(get_current_user)
):
    validate_nutrition_date(entry.entry_date)

    if entry.meal_type not in NUTRITION_MEALS:
        raise HTTPException(status_code=422, detail="Invalid meal_type")

    if entry.amount_g <= 0 or entry.amount_g > 10000:
        raise HTTPException(status_code=422, detail="amount_g must be between 0 and 10000")

    if (entry.food_id is None) == (entry.recipe_id is None):
        raise HTTPException(
            status_code=422,
            detail="Укажи продукт или рецепт",
        )

    user_id = current_user["id"]

    with get_connection() as connection:
        ensure_nutrition_tables(connection)

        if entry.recipe_id is not None:
            recipe = load_recipe(connection, entry.recipe_id, user_id)
            food_id = None
            recipe_id = recipe["id"]
            food_name = recipe["name"]
            nutrients = calculate_portion(recipe["per_100g"], entry.amount_g)
        else:
            food = get_user_nutrition_food(connection, entry.food_id, user_id)
            food_id = food["id"]
            recipe_id = None
            food_name = food["name"]
            nutrients = calculate_nutrition(food, entry.amount_g)

        cursor = connection.execute(
            """
            INSERT INTO nutrition_entries (
                user_id, food_id, recipe_id, entry_date, meal_type,
                food_name, amount_g, calories, protein, fat, carbs
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user_id, food_id, recipe_id, entry.entry_date, entry.meal_type,
                food_name, entry.amount_g,
                nutrients["calories"], nutrients["protein"],
                nutrients["fat"], nutrients["carbs"]
            )
        )
        entry_id = cursor.lastrowid

        saved_entry = connection.execute(
            """
            SELECT id, food_id, recipe_id, entry_date, meal_type, food_name,
                   amount_g, calories, protein, fat, carbs, created_at
            FROM nutrition_entries
            WHERE id = ? AND user_id = ?
            """,
            (entry_id, user_id)
        ).fetchone()

    return dict(saved_entry)


# Меняем массу, приём пищи, дату, продукт или рецепт в записи дневника.
@router.patch("/nutrition/entries/{entry_id}")
def update_nutrition_entry(
    entry_id: int,
    entry: NutritionEntryUpdate,
    current_user: dict = Depends(get_current_user)
):
    update_data = entry.model_dump(exclude_unset=True)
    if not update_data:
        raise HTTPException(status_code=400, detail="No fields to update")

    if "entry_date" in update_data:
        validate_nutrition_date(update_data["entry_date"])

    if "meal_type" in update_data and update_data["meal_type"] not in NUTRITION_MEALS:
        raise HTTPException(status_code=422, detail="Invalid meal_type")

    if "amount_g" in update_data:
        if update_data["amount_g"] is None or update_data["amount_g"] <= 0 or update_data["amount_g"] > 10000:
            raise HTTPException(status_code=422, detail="amount_g must be between 0 and 10000")

    if (
        "food_id" in update_data
        and "recipe_id" in update_data
        and update_data["food_id"] is not None
        and update_data["recipe_id"] is not None
    ):
        raise HTTPException(
            status_code=422,
            detail="Нельзя одновременно выбрать продукт и рецепт",
        )

    user_id = current_user["id"]

    with get_connection() as connection:
        ensure_nutrition_tables(connection)
        old_entry = connection.execute(
            """
            SELECT id, food_id, recipe_id, amount_g, meal_type, entry_date,
                   food_name, calories, protein, fat, carbs
            FROM nutrition_entries
            WHERE id = ? AND user_id = ?
            """,
            (entry_id, user_id)
        ).fetchone()

        if old_entry is None:
            raise HTTPException(status_code=404, detail="Nutrition entry not found")

        amount_g = update_data.get("amount_g", old_entry["amount_g"])
        meal_type = update_data.get("meal_type", old_entry["meal_type"])
        entry_date = update_data.get("entry_date", old_entry["entry_date"])
        food_id = old_entry["food_id"]
        recipe_id = old_entry["recipe_id"]
        food_name = old_entry["food_name"]

        if (
            "recipe_id" in update_data
            and update_data["recipe_id"] is not None
        ):
            recipe = load_recipe(connection, update_data["recipe_id"], user_id)
            food_id = None
            recipe_id = recipe["id"]
            food_name = recipe["name"]
            nutrients = calculate_portion(recipe["per_100g"], amount_g)
        elif "food_id" in update_data and update_data["food_id"] is not None:
            food = get_user_nutrition_food(connection, update_data["food_id"], user_id)
            food_id = food["id"]
            recipe_id = None
            food_name = food["name"]
            nutrients = calculate_nutrition(food, amount_g)
        elif food_id is not None:
            food = get_user_nutrition_food(connection, food_id, user_id)
            food_id = food["id"]
            food_name = food["name"]
            nutrients = calculate_nutrition(food, amount_g)
        else:
            # Продукт или рецепт мог быть удалён из справочника.
            # Историческая запись всё равно редактируется: пересчитываем её
            # по сохранённому снимку КБЖУ, не восстанавливая удалённый продукт.
            old_amount = max(float(old_entry["amount_g"] or 0), 0.0001)
            multiplier = float(amount_g) / old_amount
            nutrients = {
                "calories": round(float(old_entry["calories"]) * multiplier, 2),
                "protein": round(float(old_entry["protein"]) * multiplier, 2),
                "fat": round(float(old_entry["fat"]) * multiplier, 2),
                "carbs": round(float(old_entry["carbs"]) * multiplier, 2),
            }

        connection.execute(
            """
            UPDATE nutrition_entries
            SET food_id = ?, recipe_id = ?, entry_date = ?, meal_type = ?,
                food_name = ?, amount_g = ?, calories = ?, protein = ?,
                fat = ?, carbs = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND user_id = ?
            """,
            (
                food_id, recipe_id, entry_date, meal_type, food_name, amount_g,
                nutrients["calories"], nutrients["protein"],
                nutrients["fat"], nutrients["carbs"], entry_id, user_id
            )
        )

        saved_entry = connection.execute(
            """
            SELECT id, food_id, recipe_id, entry_date, meal_type, food_name,
                   amount_g, calories, protein, fat, carbs, created_at
            FROM nutrition_entries
            WHERE id = ? AND user_id = ?
            """,
            (entry_id, user_id)
        ).fetchone()

    return dict(saved_entry)


# Удаляем одну запись дневника, не затрагивая продукт в справочнике.
@router.delete("/nutrition/entries/{entry_id}")
def delete_nutrition_entry(
    entry_id: int,
    current_user: dict = Depends(get_current_user)
):
    with get_connection() as connection:
        ensure_nutrition_tables(connection)
        cursor = connection.execute(
            "DELETE FROM nutrition_entries WHERE id = ? AND user_id = ?",
            (entry_id, current_user["id"])
        )

        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Nutrition entry not found")

    return {"message": "Nutrition entry deleted", "id": entry_id}


# Получаем историю питания по дням за выбранный диапазон.
@router.get("/nutrition/history")
def get_nutrition_history(
    date_from: str = Query(..., description="Начальная дата: YYYY-MM-DD"),
    date_to: str = Query(..., description="Конечная дата: YYYY-MM-DD"),
    current_user: dict = Depends(get_current_user)
):
    validate_nutrition_date(date_from)
    validate_nutrition_date(date_to)

    if date_from > date_to:
        raise HTTPException(status_code=422, detail="date_from cannot be later than date_to")

    with get_connection() as connection:
        ensure_nutrition_tables(connection)
        rows = connection.execute(
            """
            SELECT
                entry_date AS date,
                ROUND(SUM(calories), 2) AS calories,
                ROUND(SUM(protein), 2) AS protein,
                ROUND(SUM(fat), 2) AS fat,
                ROUND(SUM(carbs), 2) AS carbs,
                COUNT(*) AS entries_count
            FROM nutrition_entries
            WHERE user_id = ?
              AND entry_date >= ?
              AND entry_date <= ?
            GROUP BY entry_date
            ORDER BY entry_date DESC
            """,
            (current_user["id"], date_from, date_to)
        ).fetchall()

    return [dict(row) for row in rows]
