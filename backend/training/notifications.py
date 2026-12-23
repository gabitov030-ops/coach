# Push-уведомления Coach.
#
# Устройство присылает Expo push-токен, backend хранит его вместе с
# настройками напоминаний по типам: тренировки, вода и приёмы пищи.
# Сама рассылка запускается по расписанию через POST /notifications/run
# с секретом X-Push-Secret: так она работает, даже если приложение закрыто.
# Дубликаты за день отсекает журнал push_notification_log.

import hmac
import json
import re
import urllib.request
from datetime import datetime, timedelta, timezone
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from pydantic import BaseModel, Field, field_validator

from training.auth import get_current_user
from training.config import EXPO_PUSH_API_URL, PUSH_CRON_SECRET
from training.database import get_connection
from training.schema import ensure_optional_tables, ensure_push_notification_tables

router = APIRouter()

DEFAULT_TIMEZONE = "Europe/Moscow"

# Сколько дней храним журнал отправок: он нужен только для защиты от дублей.
PUSH_LOG_RETENTION_DAYS = 14

# Размер одного батча Expo Push API.
EXPO_PUSH_BATCH_SIZE = 100

# Каналы Android для каждого типа уведомлений.
KIND_CHANNELS = {
    "workout": "workouts",
    "water": "water",
    "meal": "meals",
    "test": "workouts",
}

# Поля настроек, которые хранятся в push_preferences.
PREFERENCE_FIELDS = (
    "workouts_enabled",
    "water_enabled",
    "meals_enabled",
    "workout_reminder_hour",
    "water_start_hour",
    "water_end_hour",
    "water_interval_hours",
    "breakfast_hour",
    "lunch_hour",
    "dinner_hour",
)

DEFAULT_PREFERENCES = {
    "workouts_enabled": 0,
    "water_enabled": 0,
    "meals_enabled": 0,
    "workout_reminder_hour": 9,
    "water_start_hour": 10,
    "water_end_hour": 20,
    "water_interval_hours": 2,
    "breakfast_hour": 9,
    "lunch_hour": 13,
    "dinner_hour": 19,
}

# Расписание приёмов пищи: тип записи, поле настроек и тексты напоминания.
MEAL_SCHEDULE = (
    (
        "breakfast",
        "breakfast_hour",
        "Пора завтракать",
        "Отметь завтрак в дневнике питания.",
    ),
    (
        "lunch",
        "lunch_hour",
        "Время обеда",
        "Отметь обед в дневнике питания.",
    ),
    (
        "dinner",
        "dinner_hour",
        "Время ужина",
        "Отметь ужин в дневнике питания.",
    ),
)

TOKEN_PATTERN = re.compile(
    r"^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_\-=]{6,200}\]$"
)


# ============================================
# МОДЕЛИ ЗАПРОСОВ
# ============================================


class NotificationSettingsUpdate(BaseModel):
    workouts_enabled: bool | None = None
    water_enabled: bool | None = None
    meals_enabled: bool | None = None
    workout_reminder_hour: int | None = Field(default=None, ge=0, le=23)
    water_start_hour: int | None = Field(default=None, ge=0, le=23)
    water_end_hour: int | None = Field(default=None, ge=0, le=23)
    water_interval_hours: int | None = Field(default=None, ge=1, le=8)
    breakfast_hour: int | None = Field(default=None, ge=0, le=23)
    lunch_hour: int | None = Field(default=None, ge=0, le=23)
    dinner_hour: int | None = Field(default=None, ge=0, le=23)


class DeviceRegister(BaseModel):
    token: str = Field(min_length=8, max_length=300)
    platform: Literal["android", "ios", "web"] = "android"
    device_name: str = Field(default="", max_length=120)
    app_version: str = Field(default="", max_length=32)

    @field_validator("token")
    @classmethod
    def validate_token(cls, value: str) -> str:
        token = value.strip()

        if not TOKEN_PATTERN.match(token):
            raise ValueError("Некорректный push-токен устройства")

        return token


# ============================================
# НАСТРОЙКИ И УСТРОЙСТВА
# ============================================


# Возвращаем настройки пользователя, создавая строку со значениями по умолчанию.
def get_or_create_preferences(connection, user_id: int) -> dict:
    connection.execute(
        "INSERT OR IGNORE INTO push_preferences (user_id) VALUES (?)",
        (user_id,),
    )

    row = connection.execute(
        "SELECT * FROM push_preferences WHERE user_id = ?",
        (user_id,),
    ).fetchone()

    return {field: row[field] for field in PREFERENCE_FIELDS}


# Значения настроек для бэкапа: булевы флаги и целые часы.
def get_preferences_for_backup(connection, user_id: int) -> dict:
    row = connection.execute(
        "SELECT * FROM push_preferences WHERE user_id = ?",
        (user_id,),
    ).fetchone()

    if row is None:
        values = dict(DEFAULT_PREFERENCES)
    else:
        values = {field: row[field] for field in PREFERENCE_FIELDS}

    for flag in ("workouts_enabled", "water_enabled", "meals_enabled"):
        values[flag] = bool(values[flag])

    return values


def count_user_devices(connection, user_id: int) -> int:
    row = connection.execute(
        "SELECT COUNT(*) AS count FROM push_devices WHERE user_id = ?",
        (user_id,),
    ).fetchone()

    return int(row["count"])


def get_user_timezone_name(connection, user_id: int) -> str:
    row = connection.execute(
        "SELECT timezone FROM profiles WHERE user_id = ?",
        (user_id,),
    ).fetchone()

    return (row["timezone"] if row else None) or DEFAULT_TIMEZONE


def serialize_preferences(connection, user_id: int) -> dict:
    preferences = get_or_create_preferences(connection, user_id)

    return {
        "workouts_enabled": bool(preferences["workouts_enabled"]),
        "water_enabled": bool(preferences["water_enabled"]),
        "meals_enabled": bool(preferences["meals_enabled"]),
        "workout_reminder_hour": int(preferences["workout_reminder_hour"]),
        "water_start_hour": int(preferences["water_start_hour"]),
        "water_end_hour": int(preferences["water_end_hour"]),
        "water_interval_hours": int(preferences["water_interval_hours"]),
        "breakfast_hour": int(preferences["breakfast_hour"]),
        "lunch_hour": int(preferences["lunch_hour"]),
        "dinner_hour": int(preferences["dinner_hour"]),
        "timezone": get_user_timezone_name(connection, user_id),
        "devices_count": count_user_devices(connection, user_id),
    }


@router.get("/settings")
def read_notification_settings(current_user: dict = Depends(get_current_user)):
    with get_connection() as connection:
        ensure_push_notification_tables(connection)
        return serialize_preferences(connection, current_user["id"])


@router.patch("/settings")
def update_notification_settings(
    payload: NotificationSettingsUpdate,
    current_user: dict = Depends(get_current_user),
):
    updates = payload.model_dump(exclude_unset=True, exclude_none=True)

    if not updates:
        raise HTTPException(status_code=422, detail="No fields to update")

    user_id = current_user["id"]

    with get_connection() as connection:
        ensure_push_notification_tables(connection)
        current = get_or_create_preferences(connection, user_id)
        merged = {**current, **updates}

        if int(merged["water_start_hour"]) > int(merged["water_end_hour"]):
            raise HTTPException(
                status_code=422,
                detail=(
                    "Время начала напоминаний о воде должно быть раньше "
                    "времени окончания."
                ),
            )

        assignments = ", ".join(f"{field} = ?" for field in PREFERENCE_FIELDS)
        values = [int(merged[field]) for field in PREFERENCE_FIELDS]

        connection.execute(
            f"""
            UPDATE push_preferences
            SET {assignments}, updated_at = CURRENT_TIMESTAMP
            WHERE user_id = ?
            """,
            (*values, user_id),
        )

        return serialize_preferences(connection, user_id)


@router.post("/devices")
def register_push_device(
    device: DeviceRegister,
    current_user: dict = Depends(get_current_user),
):
    user_id = current_user["id"]

    with get_connection() as connection:
        ensure_push_notification_tables(connection)

        # Один и тот же телефон может войти в другой аккаунт:
        # в этом случае токен перепривязывается к новому пользователю.
        connection.execute(
            """
            INSERT INTO push_devices (
                user_id, token, platform, device_name, app_version
            )
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(token) DO UPDATE SET
                user_id = excluded.user_id,
                platform = excluded.platform,
                device_name = excluded.device_name,
                app_version = excluded.app_version,
                updated_at = CURRENT_TIMESTAMP
            """,
            (
                user_id,
                device.token,
                device.platform,
                device.device_name.strip(),
                device.app_version.strip(),
            ),
        )

        devices_count = count_user_devices(connection, user_id)

    return {
        "message": "Устройство подключено к push-уведомлениям.",
        "devices_count": devices_count,
    }


@router.delete("/devices")
def remove_push_device(
    token: str = Query(..., min_length=1, max_length=300),
    current_user: dict = Depends(get_current_user),
):
    with get_connection() as connection:
        ensure_push_notification_tables(connection)
        cursor = connection.execute(
            "DELETE FROM push_devices WHERE token = ? AND user_id = ?",
            (token.strip(), current_user["id"]),
        )
        removed = cursor.rowcount > 0

    return {"removed": removed}


# ============================================
# ОТПРАВКА ЧЕРЕЗ EXPO PUSH API
# ============================================


def build_push_message(
    token: str,
    title: str,
    body: str,
    data: dict,
    channel_id: str,
) -> dict:
    return {
        "to": token,
        "title": title,
        "body": body,
        "data": data,
        "sound": "default",
        "priority": "default",
        "channelId": channel_id,
    }


# Отправляем пачку сообщений в Expo Push API и возвращаем квитанции.
def _post_expo_push(messages: list[dict]) -> list[dict]:
    request = urllib.request.Request(
        EXPO_PUSH_API_URL,
        data=json.dumps(messages, ensure_ascii=False).encode("utf-8"),
        headers={
            "Accept": "application/json",
            "Content-Type": "application/json",
        },
        method="POST",
    )

    with urllib.request.urlopen(request, timeout=15) as response:
        payload = json.loads(response.read().decode("utf-8"))

    tickets = payload.get("data")

    if not isinstance(tickets, list):
        raise RuntimeError("Expo Push API вернул неожиданный ответ")

    return tickets


# Разбиваем сообщения на батчи по 100 штук.
def send_expo_push(messages: list[dict]) -> list[dict]:
    tickets: list[dict] = []

    for start in range(0, len(messages), EXPO_PUSH_BATCH_SIZE):
        chunk = messages[start : start + EXPO_PUSH_BATCH_SIZE]
        chunk_tickets = _post_expo_push(chunk)

        if len(chunk_tickets) != len(chunk):
            chunk_tickets = [
                {
                    "status": "error",
                    "message": "Некорректный ответ Expo Push API",
                    "details": {},
                }
                for _ in chunk
            ]

        tickets.extend(chunk_tickets)

    return tickets


# Считаем успешные и ошибочные квитанции, а также мёртвые токены.
def summarize_tickets(messages: list[dict], tickets: list[dict]):
    sent = 0
    failed = 0
    dead_tokens: set[str] = set()

    for index, message in enumerate(messages):
        ticket = tickets[index] if index < len(tickets) else {}
        if not isinstance(ticket, dict):
            ticket = {}

        if ticket.get("status") == "ok":
            sent += 1
            continue

        failed += 1
        details = ticket.get("details")

        if isinstance(details, dict) and details.get("error") == "DeviceNotRegistered":
            dead_tokens.add(message["to"])

    return sent, failed, dead_tokens


def delete_push_tokens(tokens: set[str]):
    if not tokens:
        return

    with get_connection() as connection:
        ensure_push_notification_tables(connection)
        for token in tokens:
            connection.execute("DELETE FROM push_devices WHERE token = ?", (token,))


# Отправляем тестовое уведомление на все устройства пользователя.
@router.post("/test")
def send_test_notification(current_user: dict = Depends(get_current_user)):
    user_id = current_user["id"]

    with get_connection() as connection:
        ensure_push_notification_tables(connection)
        tokens = [
            row["token"]
            for row in connection.execute(
                "SELECT token FROM push_devices WHERE user_id = ? ORDER BY id",
                (user_id,),
            ).fetchall()
        ]

    if not tokens:
        raise HTTPException(
            status_code=400,
            detail="Сначала включи уведомления на устройстве.",
        )

    messages = [
        build_push_message(
            token,
            "Coach на связи",
            "Push-уведомления работают. Напомним о тренировке, воде и питании вовремя.",
            {"type": "test", "screen": "profile"},
            KIND_CHANNELS["test"],
        )
        for token in tokens
    ]

    try:
        tickets = send_expo_push(messages)
    except Exception as error:
        raise HTTPException(
            status_code=502,
            detail="Не удалось отправить тестовое уведомление.",
        ) from error

    sent, failed, dead_tokens = summarize_tickets(messages, tickets)
    delete_push_tokens(dead_tokens)

    return {
        "message": "Тестовое уведомление отправлено.",
        "sent": sent,
        "failed": failed,
    }


# ============================================
# РАССЫЛКА ПО РАСПИСАНИЮ
# ============================================


def resolve_user_timezone(connection, user_id: int) -> ZoneInfo:
    name = get_user_timezone_name(connection, user_id)

    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError):
        return ZoneInfo(DEFAULT_TIMEZONE)


def was_notification_sent(
    connection,
    user_id: int,
    kind: str,
    slot: str,
    local_date: str,
) -> bool:
    row = connection.execute(
        """
        SELECT 1
        FROM push_notification_log
        WHERE user_id = ? AND kind = ? AND slot = ? AND local_date = ?
        LIMIT 1
        """,
        (user_id, kind, slot, local_date),
    ).fetchone()

    return row is not None


def build_workout_notification(connection, user_id: int, local_date: str):
    rows = connection.execute(
        """
        SELECT
            event.id,
            program.name AS program_name,
            day.name AS day_name
        FROM workout_calendar_events AS event
        LEFT JOIN workout_programs AS program
            ON program.id = event.program_id
           AND program.user_id = event.user_id
        LEFT JOIN workout_days AS day
            ON day.id = event.day_id
           AND day.program_id = event.program_id
        WHERE event.user_id = ?
          AND event.scheduled_date = ?
          AND NOT EXISTS (
              SELECT 1
              FROM workout_sessions AS session
              WHERE session.user_id = event.user_id
                AND session.program_id = event.program_id
                AND session.day_id = event.day_id
                AND date(session.started_at) = date(event.scheduled_date)
                AND session.status = 'completed'
          )
        ORDER BY event.id
        """,
        (user_id, local_date),
    ).fetchall()

    if not rows:
        return None

    first = rows[0]
    day_name = first["day_name"] or "Тренировка"
    program_name = first["program_name"]
    suffix = f" · {program_name}" if program_name else ""

    if len(rows) == 1:
        body = f"{day_name}{suffix}. Не забудь разминку!"
    else:
        body = (
            f"Запланировано тренировок: {len(rows)}. "
            f"Первая — {day_name}{suffix}. Не забудь разминку!"
        )

    return {
        "kind": "workout",
        "slot": "workout",
        "title": "Тренировка сегодня",
        "body": body,
        "data": {"type": "workout", "screen": "calendar"},
    }


def build_water_notification(connection, user_id: int, local_date: str, hour: int):
    total_row = connection.execute(
        """
        SELECT COALESCE(SUM(amount_ml), 0) AS total_ml
        FROM nutrition_water_logs
        WHERE user_id = ? AND entry_date = ?
        """,
        (user_id, local_date),
    ).fetchone()

    targets_row = connection.execute(
        "SELECT water_goal_ml FROM nutrition_targets WHERE user_id = ?",
        (user_id,),
    ).fetchone()

    total_ml = int(total_row["total_ml"] or 0)
    goal_ml = int(round(float(targets_row["water_goal_ml"]))) if targets_row else 2000

    if goal_ml <= 0:
        goal_ml = 2000

    # Если дневная цель уже достигнута, напоминание не нужно.
    if total_ml >= goal_ml:
        return None

    remaining_ml = goal_ml - total_ml

    if total_ml <= 0:
        body = f"Сегодня ещё не было воды. Цель — {goal_ml} мл."
    else:
        body = (
            f"Выпито {total_ml} мл из {goal_ml} мл. "
            f"Осталось {remaining_ml} мл."
        )

    return {
        "kind": "water",
        "slot": f"water:{hour:02d}",
        "title": "Время выпить воды",
        "body": body,
        "data": {"type": "water", "screen": "nutrition"},
    }


def is_meal_logged(
    connection,
    user_id: int,
    local_date: str,
    meal_type: str,
) -> bool:
    row = connection.execute(
        """
        SELECT 1
        FROM nutrition_entries
        WHERE user_id = ? AND entry_date = ? AND meal_type = ?
        LIMIT 1
        """,
        (user_id, local_date, meal_type),
    ).fetchone()

    return row is not None


def is_water_slot(preferences: dict, local_hour: int) -> bool:
    start_hour = int(preferences["water_start_hour"])
    end_hour = int(preferences["water_end_hour"])
    interval = max(1, int(preferences["water_interval_hours"]))

    if local_hour < start_hour or local_hour > end_hour:
        return False

    return (local_hour - start_hour) % interval == 0


def collect_due_notifications(
    connection,
    user_id: int,
    preferences: dict,
    local_date: str,
    local_hour: int,
) -> list[dict]:
    items: list[dict] = []

    if preferences["workouts_enabled"] and local_hour == int(
        preferences["workout_reminder_hour"]
    ):
        workout = build_workout_notification(connection, user_id, local_date)

        if workout is not None:
            items.append(workout)

    if preferences["water_enabled"] and is_water_slot(preferences, local_hour):
        water = build_water_notification(connection, user_id, local_date, local_hour)

        if water is not None:
            items.append(water)

    if preferences["meals_enabled"]:
        for meal_type, hour_field, title, body in MEAL_SCHEDULE:
            if local_hour != int(preferences[hour_field]):
                continue

            if is_meal_logged(connection, user_id, local_date, meal_type):
                continue

            items.append(
                {
                    "kind": "meal",
                    "slot": meal_type,
                    "title": title,
                    "body": body,
                    "data": {
                        "type": "meal",
                        "meal": meal_type,
                        "screen": "nutrition",
                    },
                }
            )

    return items


def run_due_notifications(
    now_utc: datetime | None = None,
    dry_run: bool = False,
) -> dict:
    moment = now_utc or datetime.now(timezone.utc)

    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)

    moment = moment.astimezone(timezone.utc)
    cutoff_date = (moment.date() - timedelta(days=PUSH_LOG_RETENTION_DAYS)).isoformat()

    due_items: list[dict] = []
    messages: list[dict] = []
    # Для каждого сообщения помним, какому пункту рассылки оно принадлежит:
    # в журнал попадут только пункты, доставленные хотя бы на одно устройство.
    message_item_indexes: list[int] = []

    with get_connection() as connection:
        ensure_optional_tables(connection)
        connection.execute(
            "DELETE FROM push_notification_log WHERE local_date < ?",
            (cutoff_date,),
        )

        user_rows = connection.execute(
            "SELECT DISTINCT user_id FROM push_devices ORDER BY user_id"
        ).fetchall()

        for user_row in user_rows:
            user_id = user_row["user_id"]
            tokens = [
                row["token"]
                for row in connection.execute(
                    "SELECT token FROM push_devices WHERE user_id = ? ORDER BY id",
                    (user_id,),
                ).fetchall()
            ]

            if not tokens:
                continue

            preferences = get_or_create_preferences(connection, user_id)
            user_timezone = resolve_user_timezone(connection, user_id)
            local_now = moment.astimezone(user_timezone)
            local_date = local_now.date().isoformat()
            local_hour = local_now.hour

            candidates = collect_due_notifications(
                connection,
                user_id,
                preferences,
                local_date,
                local_hour,
            )

            for item in candidates:
                if was_notification_sent(
                    connection,
                    user_id,
                    item["kind"],
                    item["slot"],
                    local_date,
                ):
                    continue

                item_index = len(due_items)
                due_items.append(
                    {
                        "user_id": user_id,
                        "kind": item["kind"],
                        "slot": item["slot"],
                        "local_date": local_date,
                        "title": item["title"],
                        "body": item["body"],
                        "devices": len(tokens),
                        "data": item["data"],
                    }
                )

                for token in tokens:
                    messages.append(
                        build_push_message(
                            token,
                            item["title"],
                            item["body"],
                            item["data"],
                            KIND_CHANNELS[item["kind"]],
                        )
                    )
                    message_item_indexes.append(item_index)

    preview = [
        {
            "user_id": item["user_id"],
            "kind": item["kind"],
            "slot": item["slot"],
            "local_date": item["local_date"],
            "title": item["title"],
            "body": item["body"],
            "devices": item["devices"],
        }
        for item in due_items
    ]

    result = {
        "dry_run": dry_run,
        "checked_at": moment.isoformat(),
        "due": preview,
        "messages": len(messages),
        "sent": 0,
        "failed": 0,
        "removed_devices": 0,
    }

    if dry_run or not messages:
        return result

    tickets = send_expo_push(messages)
    sent, failed, dead_tokens = summarize_tickets(messages, tickets)

    # Отмечаем в журнале только те пункты, где хотя бы один тикет успешен.
    # Если все устройства временно не приняли push, следующий запуск cron
    # в этот же час попробует отправить напоминание ещё раз.
    delivered_indexes: set[int] = set()

    for index, ticket in enumerate(tickets):
        if index >= len(messages) or index >= len(message_item_indexes):
            break

        if isinstance(ticket, dict) and ticket.get("status") == "ok":
            delivered_indexes.add(message_item_indexes[index])

    with get_connection() as connection:
        ensure_push_notification_tables(connection)

        for index, item in enumerate(due_items):
            if index not in delivered_indexes:
                continue

            connection.execute(
                """
                INSERT OR IGNORE INTO push_notification_log (
                    user_id, kind, slot, local_date
                )
                VALUES (?, ?, ?, ?)
                """,
                (
                    item["user_id"],
                    item["kind"],
                    item["slot"],
                    item["local_date"],
                ),
            )

        for token in dead_tokens:
            connection.execute("DELETE FROM push_devices WHERE token = ?", (token,))

    result["sent"] = sent
    result["failed"] = failed
    result["removed_devices"] = len(dead_tokens)

    return result


def parse_run_moment(value: str | None) -> datetime:
    if not value:
        return datetime.now(timezone.utc)

    try:
        parsed = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except ValueError as error:
        raise HTTPException(
            status_code=422,
            detail="now должен быть в формате ISO-8601.",
        ) from error

    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)

    return parsed.astimezone(timezone.utc)


# Эндпоинт для cron: запускает рассылку всех назревших напоминаний.
@router.post("/run")
def run_push_notifications(
    dry_run: bool = Query(default=False),
    now: str | None = Query(
        default=None,
        description="Время запуска в ISO-8601 (для отладки и тестов)",
    ),
    x_push_secret: str | None = Header(default=None, alias="X-Push-Secret"),
):
    if not PUSH_CRON_SECRET:
        raise HTTPException(
            status_code=503,
            detail="Push-рассылка не настроена: задай COACH_PUSH_CRON_SECRET.",
        )

    if not x_push_secret or not hmac.compare_digest(x_push_secret, PUSH_CRON_SECRET):
        raise HTTPException(
            status_code=401,
            detail="Неверный секрет push-рассылки.",
        )

    moment = parse_run_moment(now)

    try:
        return run_due_notifications(moment, dry_run=dry_run)
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(
            status_code=502,
            detail="Не удалось выполнить рассылку push-уведомлений.",
        ) from error
