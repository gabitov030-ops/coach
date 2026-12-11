
# Импортируем инструменты для работы с датами и FastAPI.
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query

# Подключаем базу данных.
from training.database import get_connection

# Подключаем авторизацию пользователя.
from training.auth import get_current_user


# Создаём маршрутизатор статистики.
router = APIRouter()


# Поддерживаемые мышечные группы и их названия.
MUSCLE_GROUPS = [
    ("chest", "Грудь"),
    ("back", "Спина"),
    ("shoulders", "Плечи"),
    ("biceps", "Бицепс"),
    ("triceps", "Трицепс"),
    ("legs", "Ноги"),
    ("other", "Другое"),
]


# ============================================
# 1. ПРОВЕРКА ДАТ
# ============================================

def validate_dates(date_from, date_to):
    try:
        start = date.fromisoformat(date_from) if date_from else None
        end = date.fromisoformat(date_to) if date_to else None
    except ValueError:
        raise HTTPException(
            status_code=400,
            detail="Даты должны быть в формате YYYY-MM-DD"
        )

    if start and end and end < start:
        raise HTTPException(
            status_code=400,
            detail="date_to не может быть раньше date_from"
        )

    return start, end


# ============================================
# 2. СТАТИСТИКА ЗА ПРЕДЫДУЩИЙ ПЕРИОД
# ============================================

def get_workout_statistics_for_period(
    connection,
    user_id,
    date_from,
    date_to
):
    # Количество завершённых тренировок.
    completed_workouts = connection.execute(
        """
        SELECT COUNT(*) AS total
        FROM workout_sessions
        WHERE user_id = ?
          AND status = 'completed'
          AND date(started_at) >= date(?)
          AND date(started_at) <= date(?)
        """,
        (user_id, date_from, date_to)
    ).fetchone()["total"]

    # Количество выполненных подходов.
    completed_sets = connection.execute(
        """
        SELECT COUNT(*) AS total
        FROM workout_sets
        JOIN workout_session_exercises
            ON workout_sets.session_exercise_id =
               workout_session_exercises.id
        JOIN workout_sessions
            ON workout_session_exercises.session_id =
               workout_sessions.id
        WHERE workout_sessions.user_id = ?
          AND workout_sessions.status = 'completed'
          AND workout_sets.is_completed = 1
          AND date(workout_sessions.started_at) >= date(?)
          AND date(workout_sessions.started_at) <= date(?)
        """,
        (user_id, date_from, date_to)
    ).fetchone()["total"]

    # Общий тренировочный объём.
    total_volume = connection.execute(
        """
        SELECT COALESCE(
            SUM(workout_sets.weight * workout_sets.reps), 0
        ) AS total
        FROM workout_sets
        JOIN workout_session_exercises
            ON workout_sets.session_exercise_id =
               workout_session_exercises.id
        JOIN workout_sessions
            ON workout_session_exercises.session_id =
               workout_sessions.id
        WHERE workout_sessions.user_id = ?
          AND workout_sessions.status = 'completed'
          AND workout_sets.is_completed = 1
          AND date(workout_sessions.started_at) >= date(?)
          AND date(workout_sessions.started_at) <= date(?)
        """,
        (user_id, date_from, date_to)
    ).fetchone()["total"]

    # Общая продолжительность тренировок.
    total_duration = connection.execute(
        """
        SELECT COALESCE(
            SUM(
                CAST(
                    (julianday(finished_at) -
                     julianday(started_at)) * 86400
                    AS INTEGER
                )
            ),
            0
        ) AS total
        FROM workout_sessions
        WHERE user_id = ?
          AND status = 'completed'
          AND finished_at IS NOT NULL
          AND date(started_at) >= date(?)
          AND date(started_at) <= date(?)
        """,
        (user_id, date_from, date_to)
    ).fetchone()["total"]

    return {
        "completed_workouts": completed_workouts,
        "completed_sets": completed_sets,
        "total_volume_kg": round(total_volume or 0, 2),
        "total_duration_seconds": total_duration
    }


# ============================================
# 3. ОБЩАЯ СТАТИСТИКА
# ============================================

@router.get("/statistics")
def get_workout_statistics(
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    current_user: dict = Depends(get_current_user)
):
    user_id = current_user["id"]

    # Проверяем даты.
    current_start, current_end = validate_dates(date_from, date_to)

    # Рассчитываем предыдущий период такой же длины.
    previous_date_from = None
    previous_date_to = None

    if current_start and current_end:
        period_length = (current_end - current_start).days + 1

        previous_end = current_start - timedelta(days=1)
        previous_start = previous_end - timedelta(days=period_length - 1)

        previous_date_from = previous_start.isoformat()
        previous_date_to = previous_end.isoformat()

    with get_connection() as connection:

        # Формируем фильтр текущего периода.
        date_filter = ""
        params = [user_id]

        if date_from:
            date_filter += " AND date(started_at) >= date(?)"
            params.append(date_from)

        if date_to:
            date_filter += " AND date(started_at) <= date(?)"
            params.append(date_to)

        # Количество завершённых тренировок.
        completed_sessions = connection.execute(
            f"""
            SELECT COUNT(*) AS total
            FROM workout_sessions
            WHERE user_id = ?
              AND status = 'completed'
              {date_filter}
            """,
            params
        ).fetchone()["total"]

        # Продолжительность тренировок.
        total_duration = connection.execute(
            f"""
            SELECT COALESCE(
                SUM(
                    CAST(
                        (julianday(finished_at) -
                         julianday(started_at)) * 86400
                        AS INTEGER
                    )
                ),
                0
            ) AS total
            FROM workout_sessions
            WHERE user_id = ?
              AND status = 'completed'
              AND finished_at IS NOT NULL
              {date_filter}
            """,
            params
        ).fetchone()["total"]

        # Количество выполненных подходов.
        completed_sets = connection.execute(
            """
            SELECT COUNT(*) AS total
            FROM workout_sets
            JOIN workout_session_exercises
                ON workout_sets.session_exercise_id =
                   workout_session_exercises.id
            JOIN workout_sessions
                ON workout_session_exercises.session_id =
                   workout_sessions.id
            WHERE workout_sessions.user_id = ?
              AND workout_sessions.status = 'completed'
              AND workout_sets.is_completed = 1
              AND (? IS NULL OR date(workout_sessions.started_at) >= date(?))
              AND (? IS NULL OR date(workout_sessions.started_at) <= date(?))
            """,
            (user_id, date_from, date_from, date_to, date_to)
        ).fetchone()["total"]

        # Общий тренировочный объём.
        total_volume = connection.execute(
            """
            SELECT COALESCE(
                SUM(workout_sets.weight * workout_sets.reps), 0
            ) AS total
            FROM workout_sets
            JOIN workout_session_exercises
                ON workout_sets.session_exercise_id =
                   workout_session_exercises.id
            JOIN workout_sessions
                ON workout_session_exercises.session_id =
                   workout_sessions.id
            WHERE workout_sessions.user_id = ?
              AND workout_sessions.status = 'completed'
              AND workout_sets.is_completed = 1
              AND (? IS NULL OR date(workout_sessions.started_at) >= date(?))
              AND (? IS NULL OR date(workout_sessions.started_at) <= date(?))
            """,
            (user_id, date_from, date_from, date_to, date_to)
        ).fetchone()["total"]

        # Получаем статистику за предыдущий период.
        previous_statistics = None

        if previous_date_from and previous_date_to:
            previous_statistics = get_workout_statistics_for_period(
                connection,
                user_id,
                previous_date_from,
                previous_date_to
            )

        # Форматируем продолжительность.
        hours = total_duration // 3600
        minutes = (total_duration % 3600) // 60
        seconds = total_duration % 60

        return {
            "completed_workouts": completed_sessions,
            "total_duration_seconds": total_duration,
            "total_duration_formatted": (
                f"{hours:02d}:{minutes:02d}:{seconds:02d}"
            ),
            "completed_sets": completed_sets,
            "total_volume_kg": round(total_volume or 0, 2),
            "previous_period": previous_statistics
        }


# ============================================
# 4. СТАТИСТИКА ПО УПРАЖНЕНИЯМ
# ============================================

@router.get("/statistics/exercises")
def get_exercise_statistics(
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    current_user: dict = Depends(get_current_user)
):
    user_id = current_user["id"]

    validate_dates(date_from, date_to)

    with get_connection() as connection:

        exercises = connection.execute(
            """
            SELECT
                session_exercises.name AS exercise_name,
                COUNT(DISTINCT sessions.id) AS workouts_count,

                COUNT(
                    CASE WHEN sets.is_completed = 1 THEN 1 END
                ) AS completed_sets,

                COALESCE(
                    MAX(
                        CASE
                            WHEN sets.is_completed = 1 THEN sets.weight
                        END
                    ), 0
                ) AS max_weight,

                COALESCE(
                    SUM(
                        CASE
                            WHEN sets.is_completed = 1
                            THEN sets.weight * sets.reps
                            ELSE 0
                        END
                    ), 0
                ) AS total_volume

            FROM workout_session_exercises AS session_exercises

            JOIN workout_sessions AS sessions
                ON session_exercises.session_id = sessions.id

            LEFT JOIN workout_sets AS sets
                ON sets.session_exercise_id = session_exercises.id

            WHERE sessions.user_id = ?
              AND sessions.status = 'completed'
              AND (? IS NULL OR date(sessions.started_at) >= date(?))
              AND (? IS NULL OR date(sessions.started_at) <= date(?))

            GROUP BY session_exercises.name
            ORDER BY total_volume DESC
            """,
            (
                user_id,
                date_from, date_from,
                date_to, date_to
            )
        ).fetchall()

        return [
            {
                "exercise_name": exercise["exercise_name"],
                "workouts_count": exercise["workouts_count"],
                "completed_sets": exercise["completed_sets"],
                "max_weight_kg": exercise["max_weight"],
                "total_volume_kg": round(
                    exercise["total_volume"] or 0, 2
                )
            }
            for exercise in exercises
        ]


# ============================================
# 5. ДИНАМИКА ПРОГРЕССА УПРАЖНЕНИЯ
# ============================================

@router.get("/statistics/progress")
def get_exercise_progress(
    exercise_name: str,
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    current_user: dict = Depends(get_current_user)
):
    user_id = current_user["id"]

    validate_dates(date_from, date_to)

    with get_connection() as connection:

        progress = connection.execute(
            """
            SELECT
                sessions.id AS session_id,
                sessions.started_at AS workout_date,
                session_exercises.name AS exercise_name,

                COUNT(
                    CASE WHEN sets.is_completed = 1 THEN 1 END
                ) AS completed_sets,

                COALESCE(
                    MAX(
                        CASE
                            WHEN sets.is_completed = 1 THEN sets.weight
                        END
                    ), 0
                ) AS max_weight,

                COALESCE(
                    MAX(
                        CASE
                            WHEN sets.is_completed = 1 THEN sets.reps
                        END
                    ), 0
                ) AS max_reps,

                COALESCE(
                    SUM(
                        CASE
                            WHEN sets.is_completed = 1
                            THEN sets.weight * sets.reps
                            ELSE 0
                        END
                    ), 0
                ) AS total_volume,

                -- Повторения в подходе с максимальным весом.
                (
                    SELECT best_sets.reps
                    FROM workout_session_exercises AS best_exercises
                    JOIN workout_sets AS best_sets
                        ON best_sets.session_exercise_id = best_exercises.id
                    WHERE best_exercises.session_id = sessions.id
                      AND best_exercises.name = session_exercises.name
                      AND best_sets.is_completed = 1
                    ORDER BY
                        best_sets.weight DESC,
                        best_sets.reps DESC,
                        best_sets.set_number ASC,
                        best_sets.id ASC
                    LIMIT 1
                ) AS best_set_reps,

                -- Вес в подходе с максимальным количеством повторений.
                (
                    SELECT reps_sets.weight
                    FROM workout_session_exercises AS reps_exercises
                    JOIN workout_sets AS reps_sets
                        ON reps_sets.session_exercise_id = reps_exercises.id
                    WHERE reps_exercises.session_id = sessions.id
                      AND reps_exercises.name = session_exercises.name
                      AND reps_sets.is_completed = 1
                    ORDER BY
                        reps_sets.reps DESC,
                        reps_sets.weight DESC,
                        reps_sets.set_number ASC,
                        reps_sets.id ASC
                    LIMIT 1
                ) AS max_reps_weight

            FROM workout_session_exercises AS session_exercises

            JOIN workout_sessions AS sessions
                ON session_exercises.session_id = sessions.id

            LEFT JOIN workout_sets AS sets
                ON sets.session_exercise_id = session_exercises.id

            WHERE sessions.user_id = ?
              AND sessions.status = 'completed'
              AND session_exercises.name = ?
              AND (? IS NULL OR date(sessions.started_at) >= date(?))
              AND (? IS NULL OR date(sessions.started_at) <= date(?))

            GROUP BY
                sessions.id,
                sessions.started_at,
                session_exercises.name

            HAVING COUNT(
                CASE WHEN sets.is_completed = 1 THEN 1 END
            ) > 0

            ORDER BY sessions.started_at ASC
            """,
            (
                user_id,
                exercise_name,
                date_from, date_from,
                date_to, date_to
            )
        ).fetchall()

        result = []

        previous_weight = None
        previous_reps = None
        previous_volume = None

        for item in progress:
            current_weight = float(item["max_weight"] or 0)
            current_reps = int(item["max_reps"] or 0)
            current_volume = float(item["total_volume"] or 0)

            if previous_weight is not None:
                weight_change = round(
                    current_weight - previous_weight, 2
                )
                reps_change = current_reps - previous_reps
                volume_change = round(
                    current_volume - previous_volume, 2
                )
            else:
                weight_change = None
                reps_change = None
                volume_change = None

            result.append({
                "session_id": item["session_id"],
                "workout_date": item["workout_date"],
                "exercise_name": item["exercise_name"],
                "completed_sets": item["completed_sets"],
                "max_weight_kg": round(current_weight, 2),
                "max_reps": current_reps,
                "best_set_reps": int(item["best_set_reps"] or 0),
                "max_reps_weight_kg": round(
                    float(item["max_reps_weight"] or 0), 2
                ),
                "total_volume_kg": round(current_volume, 2),
                "weight_change_kg": weight_change,
                "reps_change": reps_change,
                "volume_change_kg": volume_change
            })

            previous_weight = current_weight
            previous_reps = current_reps
            previous_volume = current_volume

        return result


# ============================================
# 6. СВОДКА ПРОГРЕССА ПО ВСЕМ УПРАЖНЕНИЯМ
# ============================================

@router.get("/statistics/progress/summary")
def get_progress_summary(
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    current_user: dict = Depends(get_current_user)
):
    user_id = current_user["id"]

    validate_dates(date_from, date_to)

    with get_connection() as connection:

        exercises = connection.execute(
            """
            SELECT DISTINCT session_exercises.name
            FROM workout_session_exercises AS session_exercises

            JOIN workout_sessions AS sessions
                ON session_exercises.session_id = sessions.id

            WHERE sessions.user_id = ?
              AND sessions.status = 'completed'
              AND (? IS NULL OR date(sessions.started_at) >= date(?))
              AND (? IS NULL OR date(sessions.started_at) <= date(?))

            ORDER BY session_exercises.name
            """,
            (
                user_id,
                date_from, date_from,
                date_to, date_to
            )
        ).fetchall()

        result = []

        for exercise in exercises:

            exercise_name = exercise["name"]

            records = connection.execute(
                """
                SELECT
                    sessions.started_at AS workout_date,

                    COALESCE(
                        MAX(
                            CASE
                                WHEN sets.is_completed = 1 THEN sets.weight
                            END
                        ), 0
                    ) AS max_weight

                FROM workout_session_exercises AS session_exercises

                JOIN workout_sessions AS sessions
                    ON session_exercises.session_id = sessions.id

                LEFT JOIN workout_sets AS sets
                    ON sets.session_exercise_id = session_exercises.id

                WHERE sessions.user_id = ?
                  AND sessions.status = 'completed'
                  AND session_exercises.name = ?
                  AND (? IS NULL OR date(sessions.started_at) >= date(?))
                  AND (? IS NULL OR date(sessions.started_at) <= date(?))

                GROUP BY sessions.id, sessions.started_at

                HAVING COUNT(
                    CASE WHEN sets.is_completed = 1 THEN 1 END
                ) > 0

                ORDER BY sessions.started_at ASC
                """,
                (
                    user_id,
                    exercise_name,
                    date_from, date_from,
                    date_to, date_to
                )
            ).fetchall()

            if not records:
                continue

            first_weight = records[0]["max_weight"] or 0
            last_weight = records[-1]["max_weight"] or 0

            result.append({
                "exercise_name": exercise_name,
                "first_max_weight_kg": first_weight,
                "latest_max_weight_kg": last_weight,
                "weight_change_kg": round(
                    last_weight - first_weight, 2
                ),
                "workouts_count": len(records)
            })

        return result


# ============================================
# 7. ЛИЧНЫЕ РЕКОРДЫ И ИСТОРИЯ ИХ УЛУЧШЕНИЙ
# ============================================

@router.get("/statistics/records")
def get_personal_records(
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    current_user: dict = Depends(get_current_user)
):
    user_id = current_user["id"]

    validate_dates(date_from, date_to)

    with get_connection() as connection:

        # Получаем выполненные подходы пользователя
        # в хронологическом порядке.
        rows = connection.execute(
            """
            SELECT
                session_exercises.name AS exercise_name,
                sets.id AS set_id,
                sets.set_number,
                sets.weight,
                sets.reps,
                sessions.id AS session_id,
                sessions.started_at AS record_date

            FROM workout_sets AS sets

            JOIN workout_session_exercises AS session_exercises
                ON sets.session_exercise_id = session_exercises.id

            JOIN workout_sessions AS sessions
                ON session_exercises.session_id = sessions.id

            WHERE sessions.user_id = ?
              AND sessions.status = 'completed'
              AND sets.is_completed = 1
              AND sets.weight IS NOT NULL
              AND sets.reps IS NOT NULL
              AND (? IS NULL OR date(sessions.started_at) >= date(?))
              AND (? IS NULL OR date(sessions.started_at) <= date(?))

            ORDER BY
                session_exercises.name ASC,
                sessions.started_at ASC,
                sessions.id ASC,
                sets.set_number ASC,
                sets.id ASC
            """,
            (
                user_id,
                date_from, date_from,
                date_to, date_to
            )
        ).fetchall()

        # Группируем подходы по названиям упражнений.
        exercises = {}

        for row in rows:

            name = row["exercise_name"]
            weight = float(row["weight"])
            reps = int(row["reps"])

            if name not in exercises:
                exercises[name] = {
                    "best_weight": None,
                    "best_weight_record": None,
                    "max_reps": None,
                    "max_reps_record": None,
                    "record_history": []
                }

            exercise = exercises[name]

            # Проверяем, установлен ли новый рекорд веса.
            weight_record = (
                exercise["best_weight"] is None
                or weight > exercise["best_weight"]
            )

            # Проверяем улучшение повторений с тем же рекордным весом.
            same_weight_reps_record = (
                exercise["best_weight"] is not None
                and weight == exercise["best_weight"]
                and (
                    exercise["best_weight_record"] is None
                    or reps > exercise["best_weight_record"]["reps"]
                )
            )

            # Проверяем рекорд по количеству повторений.
            repetitions_record = (
                exercise["max_reps"] is None
                or reps > exercise["max_reps"]
                or (
                    reps == exercise["max_reps"]
                    and weight > exercise["max_reps_record"]["weight"]
                )
            )

            # Обновляем лучший результат по весу.
            if weight_record or same_weight_reps_record:
                exercise["best_weight"] = weight

                exercise["best_weight_record"] = {
                    "weight": weight,
                    "reps": reps,
                    "date": row["record_date"],
                    "session_id": row["session_id"]
                }

            # Обновляем лучший результат по повторениям.
            if repetitions_record:
                exercise["max_reps"] = reps

                exercise["max_reps_record"] = {
                    "weight": weight,
                    "reps": reps,
                    "date": row["record_date"],
                    "session_id": row["session_id"]
                }

            # Формируем список рекордов, улучшенных этим подходом.
            record_types = []

            if weight_record:
                record_types.append("weight")
            elif same_weight_reps_record:
                record_types.append("reps_at_record_weight")

            if repetitions_record:
                record_types.append("reps")

            # Не добавляем подходы, которые не улучшили рекорд.
            if not record_types:
                continue

            # Определяем тип улучшения.
            if (
                "weight" in record_types
                and "reps" in record_types
            ):
                record_type = "weight_and_reps"

            elif "weight" in record_types:
                record_type = "weight"

            elif "reps_at_record_weight" in record_types:
                record_type = "reps_at_record_weight"

            else:
                record_type = "reps"

            exercise["record_history"].append({
                "record_type": record_type,
                "weight_kg": weight,
                "reps": reps,
                "record_date": row["record_date"],
                "session_id": row["session_id"]
            })

        # Формируем ответ для Frontend.
        result = []

        for exercise_name, exercise in exercises.items():

            best_weight_record = exercise["best_weight_record"]
            max_reps_record = exercise["max_reps_record"]

            if best_weight_record is None:
                continue

            result.append({
                "exercise_name": exercise_name,

                # Старые поля оставлены для совместимости с Dashboard.
                "record_weight_kg": round(
                    best_weight_record["weight"], 2
                ),
                "record_reps": best_weight_record["reps"],
                "record_date": best_weight_record["date"],

                # Дополнительный рекорд по повторениям.
                "max_reps": max_reps_record["reps"],
                "max_reps_weight_kg": round(
                    max_reps_record["weight"], 2
                ),
                "max_reps_date": max_reps_record["date"],

                # История улучшений.
                "record_history": exercise["record_history"]
            })

        # Сначала показываем упражнения с наибольшим рекордным весом.
        result.sort(
            key=lambda item: item["record_weight_kg"],
            reverse=True
        )

        return result


# ============================================
# 8. ЧАСТОТА ТРЕНИРОВОК
# ============================================

@router.get("/statistics/frequency")
def get_workout_frequency(
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    current_user: dict = Depends(get_current_user)
):
    user_id = current_user["id"]

    validate_dates(date_from, date_to)

    with get_connection() as connection:

        # Количество тренировок по неделям.
        weekly = connection.execute(
            """
            SELECT
                strftime('%Y-W%W', started_at) AS period,
                COUNT(*) AS workouts_count

            FROM workout_sessions

            WHERE user_id = ?
              AND status = 'completed'
              AND (? IS NULL OR date(started_at) >= date(?))
              AND (? IS NULL OR date(started_at) <= date(?))

            GROUP BY strftime('%Y-W%W', started_at)
            ORDER BY period ASC
            """,
            (
                user_id,
                date_from, date_from,
                date_to, date_to
            )
        ).fetchall()

        # Количество тренировок по месяцам.
        monthly = connection.execute(
            """
            SELECT
                strftime('%Y-%m', started_at) AS period,
                COUNT(*) AS workouts_count

            FROM workout_sessions

            WHERE user_id = ?
              AND status = 'completed'
              AND (? IS NULL OR date(started_at) >= date(?))
              AND (? IS NULL OR date(started_at) <= date(?))

            GROUP BY strftime('%Y-%m', started_at)
            ORDER BY period ASC
            """,
            (
                user_id,
                date_from, date_from,
                date_to, date_to
            )
        ).fetchall()

        return {
            "weekly": [
                {
                    "period": item["period"],
                    "workouts_count": item["workouts_count"]
                }
                for item in weekly
            ],
            "monthly": [
                {
                    "period": item["period"],
                    "workouts_count": item["workouts_count"]
                }
                for item in monthly
            ]
        }


# ============================================
# 9. АНАЛИТИКА МЫШЕЧНЫХ ГРУПП
# ============================================

@router.get("/statistics/muscle-groups")
def get_muscle_group_statistics(
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    current_user: dict = Depends(get_current_user)
):
    user_id = current_user["id"]

    validate_dates(date_from, date_to)

    with get_connection() as connection:

        rows = connection.execute(
            """
            SELECT
                COALESCE(
                    NULLIF(session_exercises.muscle_group, ''),
                    'other'
                ) AS muscle_group,

                COUNT(
                    CASE
                        WHEN workout_sets.is_completed = 1
                        THEN workout_sets.id
                    END
                ) AS completed_sets,

                COUNT(
                    DISTINCT CASE
                        WHEN workout_sets.is_completed = 1
                        THEN workout_sessions.id
                    END
                ) AS workouts_count,

                COUNT(
                    DISTINCT CASE
                        WHEN workout_sets.is_completed = 1
                        THEN session_exercises.id
                    END
                ) AS exercises_count,

                COALESCE(
                    SUM(
                        CASE
                            WHEN workout_sets.is_completed = 1
                             AND workout_sets.weight IS NOT NULL
                             AND workout_sets.reps IS NOT NULL
                            THEN workout_sets.weight * workout_sets.reps
                            ELSE 0
                        END
                    ),
                    0
                ) AS total_volume

            FROM workout_session_exercises AS session_exercises

            JOIN workout_sessions
                ON session_exercises.session_id = workout_sessions.id

            LEFT JOIN workout_sets
                ON workout_sets.session_exercise_id = session_exercises.id

            WHERE workout_sessions.user_id = ?
              AND workout_sessions.status = 'completed'
              AND (? IS NULL OR date(workout_sessions.started_at) >= date(?))
              AND (? IS NULL OR date(workout_sessions.started_at) <= date(?))

            GROUP BY
                COALESCE(
                    NULLIF(session_exercises.muscle_group, ''),
                    'other'
                )
            """,
            (
                user_id,
                date_from, date_from,
                date_to, date_to
            )
        ).fetchall()

        # Подготавливаем все группы, включая те, которые пока не тренировались.
        statistics_by_group = {
            group_code: {
                "muscle_group": group_code,
                "label": label,
                "completed_sets": 0,
                "workouts_count": 0,
                "exercises_count": 0,
                "total_volume_kg": 0
            }
            for group_code, label in MUSCLE_GROUPS
        }

        # Заполняем показатели из базы данных.
        for row in rows:
            group_code = row["muscle_group"]

            # Не теряем данные, если в старой базе встретилась неизвестная группа.
            if group_code not in statistics_by_group:
                group_code = "other"

            statistics_by_group[group_code]["completed_sets"] += (
                row["completed_sets"] or 0
            )

            statistics_by_group[group_code]["workouts_count"] += (
                row["workouts_count"] or 0
            )

            statistics_by_group[group_code]["exercises_count"] += (
                row["exercises_count"] or 0
            )

            statistics_by_group[group_code]["total_volume_kg"] += (
                row["total_volume"] or 0
            )

        result = list(statistics_by_group.values())

        # Округляем объём и возвращаем категории в стабильном порядке.
        for item in result:
            item["total_volume_kg"] = round(
                item["total_volume_kg"],
                2
            )

        return result

# ============================================
# 10. ВОССТАНОВЛЕНИЕ МЫШЕЧНЫХ ГРУПП
# ============================================

@router.get("/statistics/recovery")
def get_muscle_group_recovery(
    current_user: dict = Depends(get_current_user)
):
    user_id = current_user["id"]

    today = date.today()
    week_start = (today - timedelta(days=6)).isoformat()

    with get_connection() as connection:

        rows = connection.execute(
            """
            SELECT
                COALESCE(
                    NULLIF(session_exercises.muscle_group, ''),
                    'other'
                ) AS muscle_group,

                MAX(workout_sessions.started_at)
                    AS last_workout_at,

                COUNT(
                    CASE
                        WHEN date(workout_sessions.started_at)
                             >= date(?)
                        THEN workout_sets.id
                    END
                ) AS completed_sets_last_7_days,

                COUNT(
                    DISTINCT CASE
                        WHEN date(workout_sessions.started_at)
                             >= date(?)
                        THEN workout_sessions.id
                    END
                ) AS workouts_last_7_days

            FROM workout_session_exercises AS session_exercises

            JOIN workout_sessions
                ON session_exercises.session_id = workout_sessions.id

            JOIN workout_sets
                ON workout_sets.session_exercise_id = session_exercises.id

            WHERE workout_sessions.user_id = ?
              AND workout_sessions.status = 'completed'
              AND workout_sets.is_completed = 1

            GROUP BY
                COALESCE(
                    NULLIF(session_exercises.muscle_group, ''),
                    'other'
                )
            """,
            (week_start, week_start, user_id)
        ).fetchall()

        # Подготавливаем все мышечные группы.
        result = {
            group_code: {
                "muscle_group": group_code,
                "label": label,
                "last_workout_at": None,
                "days_since_last_workout": None,
                "completed_sets_last_7_days": 0,
                "workouts_last_7_days": 0,
            }
            for group_code, label in MUSCLE_GROUPS
        }

        # Заполняем данными из базы.
        for row in rows:

            group_code = row["muscle_group"]

            if group_code not in result:
                group_code = "other"

            item = result[group_code]

            last_workout_at = row["last_workout_at"]

            # Обрабатываем дату последней тренировки.
            if last_workout_at:
                try:
                    last_workout_date = date.fromisoformat(
                        str(last_workout_at)[:10]
                    )

                    days_since = max(
                        0,
                        (today - last_workout_date).days
                    )

                    item["last_workout_at"] = last_workout_at
                    item["days_since_last_workout"] = days_since

                except ValueError:
                    item["last_workout_at"] = last_workout_at

            item["completed_sets_last_7_days"] += (
                row["completed_sets_last_7_days"] or 0
            )

            item["workouts_last_7_days"] += (
                row["workouts_last_7_days"] or 0
            )

        return list(result.values())
