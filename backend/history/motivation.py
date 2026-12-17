# Мотивация: серия тренировочных недель и достижения.
# Все правила живут на сервере, чтобы мобильное приложение
# и будущие клиенты показывали одинаковые цифры.

from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends

from training.auth import get_current_user
from training.database import get_connection


router = APIRouter()


# Каждое достижение опирается на один из показателей:
# workouts, streak (недели подряд), volume, sets, nutrition (дни).
ACHIEVEMENTS = [
    {
        "id": "first_workout",
        "title": "Первый шаг",
        "description": "Заверши первую тренировку",
        "metric": "workouts",
        "target": 1,
        "unit": "тренировка",
    },
    {
        "id": "workouts_5",
        "title": "В ритме",
        "description": "Заверши 5 тренировок",
        "metric": "workouts",
        "target": 5,
        "unit": "тренировок",
    },
    {
        "id": "workouts_25",
        "title": "Постоянство",
        "description": "Заверши 25 тренировок",
        "metric": "workouts",
        "target": 25,
        "unit": "тренировок",
    },
    {
        "id": "workouts_100",
        "title": "Сотня",
        "description": "Заверши 100 тренировок",
        "metric": "workouts",
        "target": 100,
        "unit": "тренировок",
    },
    {
        "id": "streak_2",
        "title": "Разогрев",
        "description": "Тренируйся 2 недели подряд",
        "metric": "streak",
        "target": 2,
        "unit": "недели",
    },
    {
        "id": "streak_4",
        "title": "Месяц в деле",
        "description": "Тренируйся 4 недели подряд",
        "metric": "streak",
        "target": 4,
        "unit": "недели",
    },
    {
        "id": "streak_12",
        "title": "Квартал силы",
        "description": "Тренируйся 12 недель подряд",
        "metric": "streak",
        "target": 12,
        "unit": "недель",
    },
    {
        "id": "volume_1000",
        "title": "Первая тонна",
        "description": "Подними 1 000 кг суммарно",
        "metric": "volume",
        "target": 1000,
        "unit": "кг",
    },
    {
        "id": "volume_10000",
        "title": "Десять тонн",
        "description": "Подними 10 000 кг суммарно",
        "metric": "volume",
        "target": 10000,
        "unit": "кг",
    },
    {
        "id": "volume_50000",
        "title": "Пятьдесят тонн",
        "description": "Подними 50 000 кг суммарно",
        "metric": "volume",
        "target": 50000,
        "unit": "кг",
    },
    {
        "id": "sets_500",
        "title": "Пятьсот подходов",
        "description": "Выполни 500 подходов",
        "metric": "sets",
        "target": 500,
        "unit": "подходов",
    },
    {
        "id": "nutrition_7",
        "title": "Дневник недели",
        "description": "Заполняй питание 7 дней",
        "metric": "nutrition",
        "target": 7,
        "unit": "дней",
    },
]


# Понедельник недели, к которой относится дата.
def get_week_start(value: date) -> date:
    return value - timedelta(days=value.weekday())


# Загружаем завершённые тренировки с объёмом и подходами.
def get_completed_sessions(connection, user_id: int):
    return connection.execute(
        """
        SELECT
            ws.id,
            date(ws.started_at) AS workout_date,
            ws.started_at,
            ws.finished_at,
            CAST(
                (julianday(ws.finished_at) - julianday(ws.started_at)) * 86400
                AS INTEGER
            ) AS duration_seconds,
            COALESCE(
                SUM(
                    CASE WHEN wset.is_completed = 1
                         THEN wset.weight * wset.reps
                         ELSE 0 END
                ),
                0
            ) AS volume_kg,
            COALESCE(
                SUM(CASE WHEN wset.is_completed = 1 THEN 1 ELSE 0 END),
                0
            ) AS completed_sets
        FROM workout_sessions ws
        LEFT JOIN workout_session_exercises wse
            ON wse.session_id = ws.id
        LEFT JOIN workout_sets wset
            ON wset.session_exercise_id = wse.id
        WHERE ws.user_id = ?
          AND ws.status = 'completed'
        GROUP BY ws.id
        ORDER BY ws.started_at ASC, ws.id ASC
        """,
        (user_id,),
    ).fetchall()


# Дни, в которые пользователь вёл дневник питания.
def get_nutrition_dates(connection, user_id: int) -> list[str]:
    rows = connection.execute(
        """
        SELECT DISTINCT entry_date
        FROM nutrition_entries
        WHERE user_id = ?
        ORDER BY entry_date ASC
        """,
        (user_id,),
    ).fetchall()

    return [row["entry_date"] for row in rows]


# Считаем текущую и рекордную серии недель.
def calculate_streaks(workout_dates: list[date], today: date):
    weeks = {get_week_start(value) for value in workout_dates}
    current_week = get_week_start(today)

    # Текущая неделя не должна обнулять серию, пока она не закончилась.
    cursor = current_week if current_week in weeks else current_week - timedelta(days=7)
    current_streak = 0

    while cursor in weeks:
        current_streak += 1
        cursor -= timedelta(days=7)

    longest_streak = 0
    run = 0
    previous_week = None

    for week in sorted(weeks):
        if previous_week is not None and week == previous_week + timedelta(days=7):
            run += 1
        else:
            run = 1

        longest_streak = max(longest_streak, run)
        previous_week = week

    return current_streak, longest_streak


# Даты разблокировки достижений: когда показатель впервые достиг цели.
def calculate_unlock_dates(sessions, nutrition_dates, longest_streak):
    unlock_dates: dict[str, str] = {}

    workout_count = 0
    total_volume = 0.0
    total_sets = 0

    for session in sessions:
        workout_count += 1
        total_volume += session["volume_kg"] or 0
        total_sets += session["completed_sets"] or 0

        metrics = {
            "workouts": workout_count,
            "volume": total_volume,
            "sets": total_sets,
        }

        for achievement in ACHIEVEMENTS:
            if achievement["id"] in unlock_dates:
                continue

            metric = achievement["metric"]

            if metric not in metrics:
                continue

            if metrics[metric] >= achievement["target"]:
                unlock_dates[achievement["id"]] = session["workout_date"]

    # Питание: дата, когда был заполнен нужный по счёту день.
    for index, entry_date in enumerate(nutrition_dates, start=1):
        for achievement in ACHIEVEMENTS:
            if achievement["id"] in unlock_dates:
                continue

            if (
                achievement["metric"] == "nutrition"
                and index >= achievement["target"]
            ):
                unlock_dates[achievement["id"]] = entry_date

    # Серия: дата первой тренировки недели, завершившей нужную серию.
    first_workout_by_week: dict[date, str] = {}

    for session in sessions:
        workout_date = date.fromisoformat(session["workout_date"])
        week = get_week_start(workout_date)
        first_workout_by_week.setdefault(week, session["workout_date"])

    run = 0
    previous_week = None

    for week in sorted(first_workout_by_week):
        if previous_week is not None and week == previous_week + timedelta(days=7):
            run += 1
        else:
            run = 1

        for achievement in ACHIEVEMENTS:
            if achievement["id"] in unlock_dates:
                continue

            if (
                achievement["metric"] == "streak"
                and run >= achievement["target"]
            ):
                unlock_dates[achievement["id"]] = first_workout_by_week[week]

        previous_week = week

    # Страховка: длинная серия могла закончиться раньше, чем мы её нашли.
    if longest_streak > 0:
        for achievement in ACHIEVEMENTS:
            if achievement["id"] in unlock_dates:
                continue

            if (
                achievement["metric"] == "streak"
                and longest_streak >= achievement["target"]
            ):
                first_week = min(first_workout_by_week)
                unlock_dates[achievement["id"]] = first_workout_by_week[first_week]

    return unlock_dates


# Главный экран мотивации: серия, неделя и достижения.
@router.get("/motivation")
def get_motivation(current_user: dict = Depends(get_current_user)):
    user_id = current_user["id"]
    today = datetime.now(timezone.utc).date()

    with get_connection() as connection:
        sessions = get_completed_sessions(connection, user_id)
        nutrition_dates = get_nutrition_dates(connection, user_id)
        profile = connection.execute(
            "SELECT weekly_workout_goal FROM profiles WHERE user_id = ?",
            (user_id,),
        ).fetchone()

    weekly_target = (
        profile["weekly_workout_goal"]
        if profile is not None and profile["weekly_workout_goal"]
        else 3
    )

    workout_dates = [
        date.fromisoformat(session["workout_date"])
        for session in sessions
        if session["workout_date"]
    ]

    current_streak, longest_streak = calculate_streaks(workout_dates, today)

    total_volume = round(
        sum(session["volume_kg"] or 0 for session in sessions),
        1,
    )
    total_sets = sum(session["completed_sets"] or 0 for session in sessions)
    total_duration = sum(
        max(0, session["duration_seconds"] or 0)
        for session in sessions
    )

    current_week_start = get_week_start(today)
    week_rows = [
        session
        for session in sessions
        if session["workout_date"]
        and get_week_start(date.fromisoformat(session["workout_date"]))
        == current_week_start
    ]

    week_days = []
    workouts_by_date: dict[str, int] = {}

    for session in week_rows:
        workouts_by_date[session["workout_date"]] = (
            workouts_by_date.get(session["workout_date"], 0) + 1
        )

    for offset in range(7):
        day = current_week_start + timedelta(days=offset)
        day_key = day.isoformat()

        week_days.append({
            "date": day_key,
            "workouts": workouts_by_date.get(day_key, 0),
            "is_today": day == today,
        })

    unlock_dates = calculate_unlock_dates(
        sessions,
        nutrition_dates,
        longest_streak,
    )

    metrics = {
        "workouts": len(sessions),
        "streak": longest_streak,
        "volume": total_volume,
        "sets": total_sets,
        "nutrition": len(nutrition_dates),
    }

    achievements = []

    for achievement in ACHIEVEMENTS:
        current = metrics[achievement["metric"]]
        unlocked = current >= achievement["target"]

        achievements.append({
            "id": achievement["id"],
            "title": achievement["title"],
            "description": achievement["description"],
            "metric": achievement["metric"],
            "target": achievement["target"],
            "unit": achievement["unit"],
            "progress": min(current, achievement["target"]),
            "current": current,
            "unlocked": unlocked,
            "unlocked_at": unlock_dates.get(achievement["id"]),
        })

    last_workout_date = sessions[-1]["workout_date"] if sessions else None
    completed_this_week = len(week_rows)

    return {
        "current_streak_weeks": current_streak,
        "longest_streak_weeks": longest_streak,
        "this_week_workouts": completed_this_week,
        "weekly_goal": {
            "target": weekly_target,
            "completed": completed_this_week,
            "remaining": max(weekly_target - completed_this_week, 0),
            "progress": round(
                min(completed_this_week / weekly_target, 1),
                4,
            ),
            "is_reached": completed_this_week >= weekly_target,
            "days_left": 7 - today.weekday(),
        },
        "total_workouts": len(sessions),
        "total_volume_kg": total_volume,
        "total_sets": total_sets,
        "total_duration_seconds": total_duration,
        "nutrition_days": len(nutrition_dates),
        "last_workout_date": last_workout_date,
        "week": {
            "start": current_week_start.isoformat(),
            "days": week_days,
        },
        "achievements": achievements,
    }
