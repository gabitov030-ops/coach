# Мотивация: серия недель, достижения и прогресс.

from datetime import datetime, timedelta, timezone

from training.database import get_connection


def get_current_week_start():
    today = datetime.now(timezone.utc).date()
    return today - timedelta(days=today.weekday())


def add_completed_session(
    connection,
    user_id,
    workout,
    week_offset=0,
    weight=100,
    reps=10,
):
    # Ставим тренировку на вторник нужной недели, чтобы дата
    # не зависела от текущего дня недели.
    session_date = (
        get_current_week_start()
        - timedelta(weeks=week_offset)
        + timedelta(days=1)
    )

    cursor = connection.execute(
        """
        INSERT INTO workout_sessions (
            user_id, program_id, day_id,
            started_at, finished_at, status
        )
        VALUES (?, ?, ?, ?, ?, 'completed')
        """,
        (
            user_id,
            workout["program_id"],
            workout["day_id"],
            f"{session_date.isoformat()} 10:00:00",
            f"{session_date.isoformat()} 11:00:00",
        ),
    )

    session_id = cursor.lastrowid

    cursor = connection.execute(
        """
        INSERT INTO workout_session_exercises (
            session_id, name, exercise_order,
            planned_sets, planned_reps
        )
        VALUES (?, ?, 1, 1, '10')
        """,
        (session_id, "Жим лёжа"),
    )

    connection.execute(
        """
        INSERT INTO workout_sets (
            session_exercise_id, set_number, weight, reps, is_completed
        )
        VALUES (?, 1, ?, ?, 1)
        """,
        (cursor.lastrowid, weight, reps),
    )

    return session_date


def test_motivation_starts_empty(client, account):
    response = client.get(
        "/training/motivation",
        headers=account["headers"],
    )

    assert response.status_code == 200, response.text

    data = response.json()

    assert data["current_streak_weeks"] == 0
    assert data["longest_streak_weeks"] == 0
    assert data["this_week_workouts"] == 0
    assert data["total_workouts"] == 0
    assert data["total_volume_kg"] == 0
    assert data["total_sets"] == 0
    assert data["nutrition_days"] == 0
    assert data["last_workout_date"] is None

    assert len(data["week"]["days"]) == 7
    assert all(day["workouts"] == 0 for day in data["week"]["days"])

    assert len(data["achievements"]) == 12
    assert all(not item["unlocked"] for item in data["achievements"])
    assert data["achievements"][0]["progress"] == 0


def test_first_workout_unlocks_achievement(
    client,
    account,
    workout,
):
    headers = account["headers"]

    session = client.post(
        "/training/sessions/start",
        json={
            "program_id": workout["program_id"],
            "day_id": workout["day_id"],
        },
        headers=headers,
    )

    assert session.status_code == 200, session.text
    session_id = session.json()["session_id"]

    details = client.get(
        f"/training/sessions/{session_id}",
        headers=headers,
    ).json()

    set_id = details["exercises"][0]["sets"][0]["id"]

    assert client.patch(
        f"/training/sets/{set_id}/complete",
        params={"weight": 60, "reps": 10},
        headers=headers,
    ).status_code == 200

    assert client.patch(
        f"/training/sessions/{session_id}/finish",
        headers=headers,
    ).status_code == 200

    data = client.get(
        "/training/motivation",
        headers=headers,
    ).json()

    today = datetime.now(timezone.utc).date().isoformat()

    assert data["total_workouts"] == 1
    assert data["current_streak_weeks"] == 1
    assert data["this_week_workouts"] == 1
    assert data["total_volume_kg"] == 600
    assert data["total_sets"] == 1

    first = data["achievements"][0]
    assert first["id"] == "first_workout"
    assert first["unlocked"] is True
    assert first["unlocked_at"] == today


def test_streak_and_volume_achievements(client, account, workout):
    user_id = account["user"]["id"]
    session_dates = []

    with get_connection() as connection:
        for week_offset in range(4):
            session_dates.append(
                add_completed_session(
                    connection,
                    user_id,
                    workout,
                    week_offset=week_offset,
                )
            )

    data = client.get(
        "/training/motivation",
        headers=account["headers"],
    ).json()

    assert data["current_streak_weeks"] == 4
    assert data["longest_streak_weeks"] == 4
    assert data["total_workouts"] == 4
    assert data["total_volume_kg"] == 4000
    assert data["total_sets"] == 4

    achievements = {
        item["id"]: item for item in data["achievements"]
    }

    assert achievements["streak_2"]["unlocked"] is True
    assert achievements["streak_4"]["unlocked"] is True
    assert achievements["streak_12"]["unlocked"] is False
    assert achievements["volume_1000"]["unlocked"] is True
    assert achievements["volume_10000"]["unlocked"] is False
    assert achievements["sets_500"]["unlocked"] is False

    # Серия из 4 недель закрылась на тренировке текущей недели.
    assert (
        achievements["streak_4"]["unlocked_at"]
        == session_dates[0].isoformat()
    )


def test_nutrition_achievement(client, account):
    user_id = account["user"]["id"]
    today = datetime.now(timezone.utc).date()

    with get_connection() as connection:
        for offset in range(7):
            entry_date = today - timedelta(days=offset)

            connection.execute(
                """
                INSERT INTO nutrition_entries (
                    user_id, entry_date, meal_type,
                    food_name, amount_g, calories
                )
                VALUES (?, ?, 'breakfast', 'Овсянка', 100, 350)
                """,
                (user_id, entry_date.isoformat()),
            )

    data = client.get(
        "/training/motivation",
        headers=account["headers"],
    ).json()

    assert data["nutrition_days"] == 7

    nutrition = next(
        item
        for item in data["achievements"]
        if item["id"] == "nutrition_7"
    )

    assert nutrition["unlocked"] is True
    assert nutrition["unlocked_at"] == today.isoformat()


def test_weekly_goal_starts_at_default_three(client, account):
    data = client.get(
        "/training/motivation",
        headers=account["headers"],
    ).json()

    goal = data["weekly_goal"]

    assert goal["target"] == 3
    assert goal["completed"] == 0
    assert goal["remaining"] == 3
    assert goal["progress"] == 0
    assert goal["is_reached"] is False
    assert 1 <= goal["days_left"] <= 7


def test_weekly_goal_counts_only_current_week(client, account, workout):
    headers = account["headers"]
    user_id = account["user"]["id"]

    with get_connection() as connection:
        for _ in range(3):
            add_completed_session(connection, user_id, workout)
        # Прошлая неделя в текущую цель не попадает.
        add_completed_session(connection, user_id, workout, week_offset=1)

    goal = client.get("/training/motivation", headers=headers).json()[
        "weekly_goal"
    ]

    assert goal["target"] == 3
    assert goal["completed"] == 3
    assert goal["remaining"] == 0
    assert goal["is_reached"] is True
    assert goal["progress"] == 1

    # Поднимаем цель до 5: 3 из 5 и прогресс 0.6.
    client.post(
        "/users/profile",
        json={"weekly_workout_goal": 5},
        headers=headers,
    )
    goal = client.get("/training/motivation", headers=headers).json()[
        "weekly_goal"
    ]
    assert goal["target"] == 5
    assert goal["completed"] == 3
    assert goal["remaining"] == 2
    assert goal["is_reached"] is False
    assert goal["progress"] == 0.6

    # Цель ниже числа выполненных тренировок: прогресс не больше 1.
    client.post(
        "/users/profile",
        json={"weekly_workout_goal": 2},
        headers=headers,
    )
    goal = client.get("/training/motivation", headers=headers).json()[
        "weekly_goal"
    ]
    assert goal["target"] == 2
    assert goal["remaining"] == 0
    assert goal["is_reached"] is True
    assert goal["progress"] == 1


def test_motivation_requires_auth(client):
    response = client.get("/training/motivation")

    assert response.status_code in (401, 403)
