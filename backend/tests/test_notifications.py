# Push-уведомления: настройки, устройства, рассылка и бэкап.

import io
import json
import zipfile

import pytest

from training import notifications as notifications_module
from training.database import get_connection

PUSH_SECRET = "pytest-push-secret"
SECRET_HEADERS = {"X-Push-Secret": PUSH_SECRET}
TOKEN = "ExponentPushToken[test-device-0001]"
SECOND_TOKEN = "ExponentPushToken[test-device-0002]"


class FakePush:
    # Подменяет отправку в Expo Push API и запоминает все вызовы.
    def __init__(self):
        self.calls = []
        self.tickets = None

    def __call__(self, messages):
        self.calls.append(messages)

        if self.tickets is not None:
            return self.tickets

        return [
            {"status": "ok", "id": f"ticket-{index}"}
            for index in range(len(messages))
        ]


@pytest.fixture
def fake_push(monkeypatch):
    fake = FakePush()
    monkeypatch.setattr(notifications_module, "send_expo_push", fake)
    return fake


def make_account(client, nickname: str, email: str) -> dict:
    password = "StrongPass123"
    response = client.post(
        "/auth/register",
        json={
            "nickname": nickname,
            "email": email,
            "password": password,
            "confirm_password": password,
        },
    )
    assert response.status_code == 200, response.text

    login = client.post(
        "/auth/login",
        json={"email": email, "password": password},
    )
    assert login.status_code == 200, login.text

    token = login.json()["access_token"]
    return {
        "email": email,
        "password": password,
        "headers": {"Authorization": f"Bearer {token}"},
        "user": login.json()["user"],
    }


def register_device(client, headers, token: str = TOKEN) -> dict:
    response = client.post(
        "/notifications/devices",
        json={
            "token": token,
            "platform": "android",
            "device_name": "Pixel 9",
            "app_version": "1.4.0",
        },
        headers=headers,
    )
    assert response.status_code == 200, response.text
    return response.json()


def update_settings(client, headers, payload: dict) -> dict:
    response = client.patch(
        "/notifications/settings",
        json=payload,
        headers=headers,
    )
    assert response.status_code == 200, response.text
    return response.json()


def set_timezone(client, headers, timezone: str):
    response = client.post(
        "/users/profile",
        json={"goal": "maintenance", "timezone": timezone},
        headers=headers,
    )
    assert response.status_code == 200, response.text


def create_event(
    client,
    headers,
    workout,
    scheduled_date: str,
) -> dict:
    response = client.post(
        "/training/calendar/events",
        json={
            "program_id": workout["program_id"],
            "day_id": workout["day_id"],
            "scheduled_date": scheduled_date,
        },
        headers=headers,
    )
    assert response.status_code == 200, response.text
    return response.json()


def run_cron(
    client,
    now: str | None = None,
    dry_run: bool = False,
    secret: str | None = PUSH_SECRET,
):
    params = {}

    if now:
        params["now"] = now

    if dry_run:
        params["dry_run"] = "true"

    headers = {"X-Push-Secret": secret} if secret is not None else {}
    return client.post("/notifications/run", params=params, headers=headers)


def create_food(client, headers, name: str = "Рис") -> dict:
    response = client.post(
        "/training/nutrition/foods",
        json={
            "name": name,
            "calories": 130,
            "protein": 3,
            "fat": 0.5,
            "carbs": 28,
        },
        headers=headers,
    )
    assert response.status_code == 200, response.text
    return response.json()


def add_meal_entry(
    client,
    headers,
    food_id: int,
    entry_date: str,
    meal_type: str,
):
    response = client.post(
        "/training/nutrition/entries",
        json={
            "food_id": food_id,
            "amount_g": 100,
            "meal_type": meal_type,
            "entry_date": entry_date,
        },
        headers=headers,
    )
    assert response.status_code == 200, response.text


def add_water(client, headers, entry_date: str, amount_ml: int):
    response = client.post(
        "/training/nutrition/water",
        json={"entry_date": entry_date, "amount_ml": amount_ml},
        headers=headers,
    )
    assert response.status_code == 200, response.text


def table_count(table: str) -> int:
    with get_connection() as connection:
        row = connection.execute(f"SELECT COUNT(*) AS count FROM {table}").fetchone()

    return int(row["count"])


# ============================================
# ДОСТУП И НАСТРОЙКИ
# ============================================


def test_notification_routes_require_auth(client):
    assert client.get("/notifications/settings").status_code == 401
    assert (
        client.patch(
            "/notifications/settings",
            json={"water_enabled": True},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/notifications/devices",
            json={"token": TOKEN, "platform": "android"},
        ).status_code
        == 401
    )
    assert (
        client.delete(
            "/notifications/devices",
            params={"token": TOKEN},
        ).status_code
        == 401
    )
    assert client.post("/notifications/test").status_code == 401


def test_settings_defaults_and_partial_update(client, account):
    headers = account["headers"]

    defaults = client.get("/notifications/settings", headers=headers)

    assert defaults.status_code == 200, defaults.text
    data = defaults.json()
    assert data["workouts_enabled"] is False
    assert data["water_enabled"] is False
    assert data["meals_enabled"] is False
    assert data["workout_reminder_hour"] == 9
    assert data["water_start_hour"] == 10
    assert data["water_end_hour"] == 20
    assert data["water_interval_hours"] == 2
    assert data["breakfast_hour"] == 9
    assert data["lunch_hour"] == 13
    assert data["dinner_hour"] == 19
    assert data["timezone"] == "Europe/Moscow"
    assert data["devices_count"] == 0

    updated = update_settings(
        client,
        headers,
        {"water_enabled": True, "water_start_hour": 11},
    )
    assert updated["water_enabled"] is True
    assert updated["water_start_hour"] == 11
    assert updated["workouts_enabled"] is False

    # Частичное обновление не сбрасывает остальные поля.
    updated = update_settings(client, headers, {"meals_enabled": True})
    assert updated["water_enabled"] is True
    assert updated["water_start_hour"] == 11
    assert updated["meals_enabled"] is True

    persisted = client.get("/notifications/settings", headers=headers).json()
    assert persisted == updated

    invalid_range = client.patch(
        "/notifications/settings",
        json={"water_start_hour": 22},
        headers=headers,
    )
    assert invalid_range.status_code == 422

    invalid_hour = client.patch(
        "/notifications/settings",
        json={"breakfast_hour": 24},
        headers=headers,
    )
    assert invalid_hour.status_code == 422

    empty = client.patch("/notifications/settings", json={}, headers=headers)
    assert empty.status_code == 422


def test_timezone_in_settings_follows_profile(client, account):
    headers = account["headers"]
    set_timezone(client, headers, "Asia/Vladivostok")

    settings = client.get("/notifications/settings", headers=headers).json()
    assert settings["timezone"] == "Asia/Vladivostok"


# ============================================
# УСТРОЙСТВА
# ============================================


def test_device_registration_upsert_and_unregister(client, account):
    headers = account["headers"]

    first = register_device(client, headers)
    assert first["devices_count"] == 1

    # Повторная регистрация того же токена не создаёт дубль.
    repeated = register_device(client, headers)
    assert repeated["devices_count"] == 1
    assert table_count("push_devices") == 1

    other = make_account(client, "second_user", "second@example.com")
    moved = register_device(client, other["headers"], TOKEN)
    assert moved["devices_count"] == 1

    # Токен перешёл к новому пользователю.
    assert table_count("push_devices") == 1
    assert (
        client.get("/notifications/settings", headers=headers).json()["devices_count"]
        == 0
    )
    assert (
        client.get("/notifications/settings", headers=other["headers"]).json()[
            "devices_count"
        ]
        == 1
    )

    # Чужой пользователь не может удалить токен.
    foreign_delete = client.delete(
        "/notifications/devices",
        params={"token": TOKEN},
        headers=headers,
    )
    assert foreign_delete.status_code == 200
    assert foreign_delete.json()["removed"] is False

    removed = client.delete(
        "/notifications/devices",
        params={"token": TOKEN},
        headers=other["headers"],
    )
    assert removed.status_code == 200
    assert removed.json()["removed"] is True
    assert table_count("push_devices") == 0

    repeated_delete = client.delete(
        "/notifications/devices",
        params={"token": TOKEN},
        headers=other["headers"],
    )
    assert repeated_delete.json()["removed"] is False


def test_device_registration_validates_token(client, account):
    headers = account["headers"]

    for payload in (
        {"token": "not-a-push-token", "platform": "android"},
        {"token": "ExponentPushToken[short]", "platform": "windows"},
    ):
        response = client.post(
            "/notifications/devices",
            json=payload,
            headers=headers,
        )
        assert response.status_code == 422


# ============================================
# РАССЫЛКА ПО РАСПИСАНИЮ
# ============================================


def test_cron_requires_secret(client):
    assert run_cron(client, secret=None).status_code == 401
    assert run_cron(client, secret="wrong-secret").status_code == 401

    ok = run_cron(client, dry_run=True)
    assert ok.status_code == 200, ok.text
    assert ok.json()["dry_run"] is True

    bad_time = client.post(
        "/notifications/run",
        params={"now": "not-a-date"},
        headers=SECRET_HEADERS,
    )
    assert bad_time.status_code == 422


def test_due_reminders_respect_schedule_and_dedupe(
    client,
    account,
    workout,
    fake_push,
):
    headers = account["headers"]
    register_device(client, headers)
    set_timezone(client, headers, "Europe/Moscow")
    update_settings(
        client,
        headers,
        {
            "workouts_enabled": True,
            "water_enabled": True,
            "meals_enabled": True,
            "workout_reminder_hour": 9,
            "water_start_hour": 9,
            "water_end_hour": 21,
            "water_interval_hours": 2,
            "breakfast_hour": 9,
            "lunch_hour": 13,
            "dinner_hour": 19,
        },
    )
    create_event(client, headers, workout, "2026-01-15")

    # 06:00 UTC = 09:00 по Москве: тренировка, вода и завтрак.
    dry = run_cron(client, now="2026-01-15T06:00:00Z", dry_run=True)
    assert dry.status_code == 200, dry.text
    dry_data = dry.json()
    assert dry_data["dry_run"] is True
    assert dry_data["messages"] == 3
    assert {item["kind"] for item in dry_data["due"]} == {
        "workout",
        "water",
        "meal",
    }
    assert {item["slot"] for item in dry_data["due"]} == {
        "workout",
        "water:09",
        "breakfast",
    }
    assert len(fake_push.calls) == 0
    assert table_count("push_notification_log") == 0

    real = run_cron(client, now="2026-01-15T06:00:00Z")
    assert real.status_code == 200, real.text
    data = real.json()
    assert data["sent"] == 3
    assert data["failed"] == 0
    assert data["messages"] == 3
    assert len(fake_push.calls) == 1

    messages = fake_push.calls[0]
    assert all(message["to"] == TOKEN for message in messages)
    assert {message["channelId"] for message in messages} == {
        "workouts",
        "water",
        "meals",
    }
    workout_message = next(
        message for message in messages if message["data"]["type"] == "workout"
    )
    assert workout_message["title"] == "Тренировка сегодня"
    assert "День 1" in workout_message["body"]
    assert "Тестовая программа" in workout_message["body"]
    assert workout_message["data"]["screen"] == "calendar"

    water_message = next(
        message for message in messages if message["data"]["type"] == "water"
    )
    assert "2000" in water_message["body"]
    assert water_message["data"]["screen"] == "nutrition"

    meal_message = next(
        message for message in messages if message["data"]["type"] == "meal"
    )
    assert meal_message["data"]["meal"] == "breakfast"

    # Повторный запуск в тот же час не дублирует отправку.
    repeat = run_cron(client, now="2026-01-15T06:15:00Z")
    assert repeat.status_code == 200
    assert repeat.json()["due"] == []
    assert repeat.json()["messages"] == 0
    assert len(fake_push.calls) == 1
    assert table_count("push_notification_log") == 3

    # 08:00 UTC = 11:00 по Москве: напоминание о воде с прогрессом.
    add_water(client, headers, "2026-01-15", 500)
    water_run = run_cron(client, now="2026-01-15T08:00:00Z")
    assert water_run.status_code == 200, water_run.text
    water_data = water_run.json()
    assert water_data["sent"] == 1
    assert [item["slot"] for item in water_data["due"]] == ["water:11"]
    assert "500" in fake_push.calls[1][0]["body"]
    assert "1500" in fake_push.calls[1][0]["body"]

    # Добираем цель по воде: в 13:00 остаётся только обед.
    add_water(client, headers, "2026-01-15", 1500)
    lunch_run = run_cron(client, now="2026-01-15T10:00:00Z")
    assert lunch_run.status_code == 200, lunch_run.text
    lunch_data = lunch_run.json()
    assert [item["slot"] for item in lunch_data["due"]] == ["lunch"]
    assert lunch_data["sent"] == 1
    assert fake_push.calls[2][0]["title"] == "Время обеда"

    # В 19:00 цель по воде достигнута, а ужин ещё не отмечен.
    dinner_run = run_cron(client, now="2026-01-15T16:00:00Z")
    assert dinner_run.status_code == 200, dinner_run.text
    dinner_data = dinner_run.json()
    assert [item["slot"] for item in dinner_data["due"]] == ["dinner"]
    assert fake_push.calls[3][0]["title"] == "Время ужина"


def test_timezone_shifts_local_date(client, account, workout, fake_push):
    headers = account["headers"]
    register_device(client, headers)
    set_timezone(client, headers, "Asia/Vladivostok")
    update_settings(client, headers, {"workouts_enabled": True})
    create_event(client, headers, workout, "2026-01-16")

    # 23:00 UTC 15 января = 09:00 16 января во Владивостоке.
    response = run_cron(client, now="2026-01-15T23:00:00Z")

    assert response.status_code == 200, response.text
    data = response.json()
    assert data["sent"] == 1
    assert data["due"][0]["local_date"] == "2026-01-16"
    assert data["due"][0]["slot"] == "workout"


def test_completed_workout_is_not_reminded(
    client,
    account,
    workout,
    fake_push,
):
    headers = account["headers"]
    register_device(client, headers)
    set_timezone(client, headers, "Europe/Moscow")
    update_settings(client, headers, {"workouts_enabled": True})
    create_event(client, headers, workout, "2026-01-15")

    with get_connection() as connection:
        connection.execute(
            """
            INSERT INTO workout_sessions (
                user_id, program_id, day_id, started_at, status
            )
            VALUES (?, ?, ?, ?, 'completed')
            """,
            (
                account["user"]["id"],
                workout["program_id"],
                workout["day_id"],
                "2026-01-15 07:00:00",
            ),
        )

    response = run_cron(client, now="2026-01-15T06:00:00Z")

    assert response.status_code == 200, response.text
    assert response.json()["due"] == []
    assert len(fake_push.calls) == 0


def test_meal_reminder_skipped_when_meal_is_logged(
    client,
    account,
    fake_push,
):
    headers = account["headers"]
    register_device(client, headers)
    set_timezone(client, headers, "Europe/Moscow")
    update_settings(
        client,
        headers,
        {
            "meals_enabled": True,
            "lunch_hour": 13,
        },
    )
    food = create_food(client, headers)
    add_meal_entry(client, headers, food["id"], "2026-01-15", "lunch")

    skipped = run_cron(client, now="2026-01-15T10:00:00Z")
    assert skipped.status_code == 200, skipped.text
    assert skipped.json()["due"] == []
    assert len(fake_push.calls) == 0

    # На следующий день обед не отмечен — напоминание приходит.
    next_day = run_cron(client, now="2026-01-16T10:00:00Z")
    assert next_day.status_code == 200, next_day.text
    due = next_day.json()["due"]
    assert [item["slot"] for item in due] == ["lunch"]


def test_disabled_types_are_not_sent(client, account, workout, fake_push):
    headers = account["headers"]
    register_device(client, headers)
    set_timezone(client, headers, "Europe/Moscow")
    create_event(client, headers, workout, "2026-01-15")

    # По умолчанию все типы выключены.
    response = run_cron(client, now="2026-01-15T06:00:00Z")

    assert response.status_code == 200, response.text
    assert response.json()["due"] == []
    assert len(fake_push.calls) == 0


def test_multiple_devices_and_dead_token_removal(
    client,
    account,
    workout,
    fake_push,
):
    headers = account["headers"]
    register_device(client, headers, TOKEN)
    register_device(client, headers, SECOND_TOKEN)
    set_timezone(client, headers, "Europe/Moscow")
    update_settings(client, headers, {"workouts_enabled": True})
    create_event(client, headers, workout, "2026-01-15")

    fake_push.tickets = [
        {
            "status": "error",
            "message": "Token is not registered",
            "details": {"error": "DeviceNotRegistered"},
        },
        {"status": "ok", "id": "ticket-second"},
    ]

    response = run_cron(client, now="2026-01-15T06:00:00Z")

    assert response.status_code == 200, response.text
    data = response.json()
    assert data["messages"] == 2
    assert data["sent"] == 1
    assert data["failed"] == 1
    assert data["removed_devices"] == 1

    settings = client.get("/notifications/settings", headers=headers).json()
    assert settings["devices_count"] == 1

    roles = [message["to"] for message in fake_push.calls[0]]
    assert roles == [TOKEN, SECOND_TOKEN]


def test_failed_delivery_is_retried_on_next_run(
    client,
    account,
    workout,
    fake_push,
):
    headers = account["headers"]
    register_device(client, headers)
    set_timezone(client, headers, "Europe/Moscow")
    update_settings(client, headers, {"workouts_enabled": True})
    create_event(client, headers, workout, "2026-01-15")

    # Временная ошибка доставки: тикет не ok, но токен не мёртвый.
    fake_push.tickets = [
        {
            "status": "error",
            "message": "Message rate exceeded",
            "details": {"error": "MessageRateExceeded"},
        }
    ]

    failed = run_cron(client, now="2026-01-15T06:00:00Z")
    assert failed.status_code == 200, failed.text
    assert failed.json()["sent"] == 0
    assert failed.json()["failed"] == 1
    # Недоставленное напоминание не попало в журнал и будет повторено.
    assert table_count("push_notification_log") == 0

    fake_push.tickets = None
    retried = run_cron(client, now="2026-01-15T06:15:00Z")
    assert retried.status_code == 200, retried.text
    assert retried.json()["due"][0]["slot"] == "workout"
    assert retried.json()["sent"] == 1
    assert table_count("push_notification_log") == 1


def test_test_notification(client, account, fake_push):
    headers = account["headers"]

    no_devices = client.post("/notifications/test", headers=headers)
    assert no_devices.status_code == 400

    register_device(client, headers)
    sent = client.post("/notifications/test", headers=headers)
    assert sent.status_code == 200, sent.text
    assert sent.json()["sent"] == 1
    assert sent.json()["failed"] == 0

    message = fake_push.calls[0][0]
    assert message["title"] == "Coach на связи"
    assert message["data"] == {"type": "test", "screen": "profile"}
    assert message["channelId"] == "workouts"

    fake_push.tickets = [
        {
            "status": "error",
            "details": {"error": "DeviceNotRegistered"},
        }
    ]
    failed = client.post("/notifications/test", headers=headers)
    assert failed.status_code == 200
    assert failed.json()["failed"] == 1
    assert table_count("push_devices") == 0


# ============================================
# УДАЛЕНИЕ АККАУНТА И БЭКАП
# ============================================


def test_delete_account_removes_push_data(client, account):
    headers = account["headers"]
    register_device(client, headers)
    update_settings(client, headers, {"water_enabled": True})

    with get_connection() as connection:
        connection.execute(
            """
            INSERT INTO push_notification_log (user_id, kind, slot, local_date)
            VALUES (?, 'water', 'water:10', '2026-01-15')
            """,
            (account["user"]["id"],),
        )

    response = client.post(
        "/auth/account/delete",
        json={"password": account["password"]},
        headers=headers,
    )
    assert response.status_code == 200, response.text
    assert table_count("push_devices") == 0
    assert table_count("push_preferences") == 0
    assert table_count("push_notification_log") == 0


def test_backup_exports_and_restores_notification_settings(
    client,
    account,
):
    headers = account["headers"]
    register_device(client, headers)
    update_settings(
        client,
        headers,
        {
            "workouts_enabled": True,
            "water_enabled": True,
            "water_start_hour": 11,
            "water_end_hour": 19,
            "water_interval_hours": 3,
            "breakfast_hour": 8,
        },
    )

    exported = client.get("/users/export", headers=headers)
    assert exported.status_code == 200, exported.text

    with zipfile.ZipFile(io.BytesIO(exported.content)) as archive:
        manifest = json.loads(archive.read("coach-backup.json"))

    notifications = manifest["notifications"]
    assert notifications["workouts_enabled"] is True
    assert notifications["water_enabled"] is True
    assert notifications["meals_enabled"] is False
    assert notifications["water_start_hour"] == 11
    assert notifications["water_end_hour"] == 19
    assert notifications["water_interval_hours"] == 3
    assert notifications["breakfast_hour"] == 8

    # Токены устройств в манифест не попадают.
    assert TOKEN not in json.dumps(manifest)

    other = make_account(client, "restore_user", "restore@example.com")
    imported = client.post(
        "/users/import",
        files={"file": ("coach-backup.zip", exported.content, "application/zip")},
        data={"mode": "replace"},
        headers=other["headers"],
    )
    assert imported.status_code == 200, imported.text
    assert imported.json()["counts"]["notification_settings"] == 1

    restored = client.get(
        "/notifications/settings",
        headers=other["headers"],
    ).json()
    assert restored["workouts_enabled"] is True
    assert restored["water_enabled"] is True
    assert restored["water_start_hour"] == 11
    assert restored["water_end_hour"] == 19
    assert restored["water_interval_hours"] == 3
    assert restored["breakfast_hour"] == 8
    assert restored["devices_count"] == 0
