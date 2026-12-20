# Экспорт и импорт данных: бэкап ZIP, CSV-выгрузки и восстановление.

import base64
import io
import json
import zipfile
from datetime import date, timedelta

from training.config import UPLOADS_DIR
from training.database import get_connection
from training.progress_photos import PROGRESS_DIR
from training.seed import STARTER_FOODS

# Минимальный валидный PNG 1x1 (прозрачный пиксель).
TINY_PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk"
    "YPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="
)

AVATAR_DIR = UPLOADS_DIR / "avatars"


def day(offset: int = 0) -> str:
    return (date.today() + timedelta(days=offset)).isoformat()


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


def upload_avatar(client, headers):
    return client.post(
        "/users/profile/avatar",
        files={"file": ("avatar.png", TINY_PNG, "image/png")},
        headers=headers,
    )


def upload_photo(
    client,
    headers,
    *,
    taken_date: str | None = None,
    pose: str = "front",
    note: str = "",
):
    return client.post(
        "/users/progress-photos",
        files={"file": ("photo.png", TINY_PNG, "image/png")},
        data={
            "taken_date": taken_date or day(-5),
            "pose": pose,
            "note": note,
        },
        headers=headers,
    )


def create_program(client, headers, name: str = "Full Body") -> dict:
    program = client.post(
        "/training/programs",
        json={"name": name, "description": "Тестовая программа"},
        headers=headers,
    )
    assert program.status_code == 200, program.text
    program_id = program.json()["id"]

    workout_day = client.post(
        f"/training/programs/{program_id}/days",
        json={"name": "День A", "day_order": 1},
        headers=headers,
    )
    assert workout_day.status_code == 200, workout_day.text
    day_id = workout_day.json()["id"]

    exercise = client.post(
        f"/training/days/{day_id}/exercises",
        json={
            "name": "Жим лёжа",
            "muscle_group": "chest",
            "sets": 2,
            "reps": "8",
            "weight": 60,
            "rest_seconds": 90,
        },
        headers=headers,
    )
    assert exercise.status_code == 200, exercise.text

    return {
        "program_id": program_id,
        "day_id": day_id,
        "exercise_id": exercise.json()["id"],
    }


def finish_workout(client, headers, program_id: int, day_id: int) -> int:
    started = client.post(
        "/training/sessions/start",
        json={"program_id": program_id, "day_id": day_id},
        headers=headers,
    )
    assert started.status_code == 200, started.text
    session_id = started.json()["session_id"]

    details = client.get(
        f"/training/sessions/{session_id}",
        headers=headers,
    )
    assert details.status_code == 200
    first_set_id = details.json()["exercises"][0]["sets"][0]["id"]

    completed = client.patch(
        f"/training/sets/{first_set_id}/complete",
        params={"weight": 60, "reps": 10},
        headers=headers,
    )
    assert completed.status_code == 200, completed.text

    finished = client.patch(
        f"/training/sessions/{session_id}/finish",
        headers=headers,
    )
    assert finished.status_code == 200, finished.text

    return session_id


def seed_full_account(client, headers) -> dict:
    # Профиль и аватар.
    saved = client.post(
        "/users/profile",
        json={
            "age": 28,
            "height": 180,
            "weight": 82,
            "sex": "male",
            "goal": "muscle_gain",
            "custom_goal": None,
            "weekly_workout_goal": 4,
            "timezone": "Europe/Moscow",
        },
        headers=headers,
    )
    assert saved.status_code == 200, saved.text

    avatar = upload_avatar(client, headers)
    assert avatar.status_code == 200, avatar.text

    # Программа, тренировка и календарь.
    workout = create_program(client, headers)
    finish_workout(
        client,
        headers,
        workout["program_id"],
        workout["day_id"],
    )

    event = client.post(
        "/training/calendar/events",
        json={
            "program_id": workout["program_id"],
            "day_id": workout["day_id"],
            "scheduled_date": day(3),
            "note": "Следующая тренировка",
        },
        headers=headers,
    )
    assert event.status_code == 200, event.text

    # Замеры тела.
    for offset, weight in ((-5, 82), (-1, 79)):
        saved = client.post(
            "/users/measurements",
            json={
                "measured_date": day(offset),
                "weight": weight,
                "waist": 84,
                "note": "Утром",
            },
            headers=headers,
        )
        assert saved.status_code == 200, saved.text

    # Питание.
    food = client.post(
        "/training/nutrition/foods",
        json={
            "name": "Протеиновый батончик",
            "calories": 380,
            "protein": 30,
            "fat": 12,
            "carbs": 35,
            "barcode": "4601234567890",
        },
        headers=headers,
    )
    assert food.status_code == 200, food.text

    targets = client.put(
        "/training/nutrition/targets",
        json={
            "calories": 3000,
            "protein": 180,
            "fat": 90,
            "carbs": 320,
            "water_goal_ml": 2500,
        },
        headers=headers,
    )
    assert targets.status_code == 200, targets.text

    entry = client.post(
        "/training/nutrition/entries",
        json={
            "food_id": food.json()["id"],
            "amount_g": 100,
            "meal_type": "lunch",
            "entry_date": day(-1),
        },
        headers=headers,
    )
    assert entry.status_code == 200, entry.text

    # Рецепт из двух порций и запись дневника по рецепту.
    recipe = client.post(
        "/training/nutrition/recipes",
        json={
            "name": "Батончиковый десерт",
            "servings": 2,
            "cooked_weight_g": 300,
            "items": [{"food_id": food.json()["id"], "amount_g": 150}],
        },
        headers=headers,
    )
    assert recipe.status_code == 200, recipe.text

    recipe_entry = client.post(
        "/training/nutrition/entries",
        json={
            "recipe_id": recipe.json()["id"],
            "amount_g": 150,
            "meal_type": "dinner",
            "entry_date": day(-1),
        },
        headers=headers,
    )
    assert recipe_entry.status_code == 200, recipe_entry.text

    # Вода и шаблон приёма пищи.
    water = client.post(
        "/training/nutrition/water",
        json={"entry_date": day(-1), "amount_ml": 300},
        headers=headers,
    )
    assert water.status_code == 200, water.text

    template = client.post(
        "/training/nutrition/meal-templates/from-meal",
        json={
            "name": "Мой обед",
            "entry_date": day(-1),
            "meal_type": "lunch",
        },
        headers=headers,
    )
    assert template.status_code == 200, template.text

    # Фото прогресса.
    photo = upload_photo(
        client,
        headers,
        taken_date=day(-5),
        pose="side",
        note="Утром",
    )
    assert photo.status_code == 200, photo.text

    return {
        "workout": workout,
        "photo": photo.json(),
    }


def export_archive(client, headers) -> bytes:
    response = client.get("/users/export", headers=headers)
    assert response.status_code == 200, response.text
    return response.content


def read_manifest(archive_bytes: bytes) -> dict:
    with zipfile.ZipFile(io.BytesIO(archive_bytes)) as archive:
        return json.loads(archive.read("coach-backup.json"))


def build_zip(files: dict[str, bytes]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for name, data in files.items():
            archive.writestr(name, data)
    return buffer.getvalue()


def manifest_bytes(**overrides) -> bytes:
    base = {"format": "coach-backup", "version": 1}
    base.update(overrides)
    return json.dumps(base).encode("utf-8")


# ============================================
# ЭКСПОРТ
# ============================================


def test_export_requires_auth(client):
    assert client.get("/users/export").status_code == 401
    assert client.get("/users/export/csv?type=workouts").status_code == 401
    assert client.post("/users/import").status_code == 401


def test_export_zip_contains_all_user_data(client):
    account = make_account(client, "exporter", "exporter@example.com")
    headers = account["headers"]
    seeded = seed_full_account(client, headers)

    response = client.get("/users/export", headers=headers)

    assert response.status_code == 200, response.text
    assert response.headers["content-type"].startswith("application/zip")
    assert "attachment" in response.headers["content-disposition"]
    assert response.headers["content-disposition"].endswith('.zip"')

    archive_bytes = response.content

    with zipfile.ZipFile(io.BytesIO(archive_bytes)) as archive:
        names = set(archive.namelist())
        assert "coach-backup.json" in names

        document = json.loads(archive.read("coach-backup.json"))

        assert document["format"] == "coach-backup"
        assert document["version"] == 1
        assert document["exported_at"].endswith("Z")
        assert document["account"]["email"] == "exporter@example.com"
        assert document["account"]["nickname"] == "exporter"

        profile = document["profile"]
        assert profile["age"] == 28
        assert profile["height"] == 180
        assert profile["weekly_workout_goal"] == 4
        assert profile["timezone"] == "Europe/Moscow"
        assert profile["avatar"].startswith("avatar/")
        assert profile["avatar_mime"] == "image/png"
        assert profile["avatar"] in names
        assert archive.read(profile["avatar"]) == TINY_PNG

        assert len(document["programs"]) == 1
        program = document["programs"][0]
        assert program["name"] == "Full Body"
        assert len(program["days"]) == 1
        assert program["days"][0]["name"] == "День A"
        assert program["days"][0]["exercises"][0]["name"] == "Жим лёжа"
        assert program["days"][0]["exercises"][0]["sets"] == 2

        assert len(document["sessions"]) == 1
        session = document["sessions"][0]
        assert session["status"] == "completed"
        assert session["finished_at"]
        sets = session["exercises"][0]["sets"]
        assert len(sets) == 2
        completed_sets = [item for item in sets if item["is_completed"] == 1]
        assert len(completed_sets) == 1
        assert completed_sets[0]["weight"] == 60
        assert completed_sets[0]["reps"] == 10

        assert len(document["calendar_events"]) == 1
        assert document["calendar_events"][0]["scheduled_date"] == day(3)
        assert document["calendar_events"][0]["note"] == "Следующая тренировка"

        assert [item["measured_date"] for item in document["measurements"]] == [
            day(-5),
            day(-1),
        ]
        assert document["measurements"][-1]["weight"] == 79

        nutrition = document["nutrition"]
        assert nutrition["targets"] == {
            "calories": 3000,
            "protein": 180,
            "fat": 90,
            "carbs": 320,
            "water_goal_ml": 2500,
        }
        assert any(
            food["name"] == "Протеиновый батончик"
            and food["barcode"] == "4601234567890"
            for food in nutrition["foods"]
        )
        assert len(nutrition["entries"]) == 2
        lunch = next(
            entry
            for entry in nutrition["entries"]
            if entry["meal_type"] == "lunch"
        )
        assert lunch["calories"] == 380
        dinner = next(
            entry
            for entry in nutrition["entries"]
            if entry["meal_type"] == "dinner"
        )
        assert dinner["recipe_id"] is not None
        assert dinner["calories"] == 285

        assert len(nutrition["recipes"]) == 1
        recipe = nutrition["recipes"][0]
        assert recipe["name"] == "Батончиковый десерт"
        assert len(recipe["items"]) == 1
        assert recipe["items"][0]["amount_g"] == 150

        assert len(nutrition["water_logs"]) == 1
        assert nutrition["water_logs"][0]["amount_ml"] == 300

        assert len(nutrition["meal_templates"]) == 1
        meal_template = nutrition["meal_templates"][0]
        assert meal_template["name"] == "Мой обед"
        assert meal_template["meal_type"] == "lunch"
        assert len(meal_template["items"]) == 1
        assert meal_template["items"][0]["food_id"] is not None

        assert len(document["progress_photos"]) == 1
        photo = document["progress_photos"][0]
        assert photo["taken_date"] == day(-5)
        assert photo["pose"] == "side"
        assert photo["note"] == "Утром"
        assert photo["file"].startswith("photos/")
        assert photo["file"] in names
        assert archive.read(photo["file"]) == TINY_PNG

        # Исходные имена файлов не должны попадать в манифест.
        assert seeded["photo"]["image_url"].startswith("/users/progress-photos/")


def test_export_skips_missing_files_gracefully(client):
    account = make_account(client, "exporter", "exporter2@example.com")
    headers = account["headers"]
    seeded = seed_full_account(client, headers)

    # Удаляем файл фото с диска и проверяем, что экспорт всё равно собирается.
    with get_connection() as connection:
        row = connection.execute(
            "SELECT file_name FROM progress_photos WHERE id = ?",
            (seeded["photo"]["id"],),
        ).fetchone()
    (PROGRESS_DIR / row["file_name"]).unlink()

    archive_bytes = export_archive(client, headers)
    document = read_manifest(archive_bytes)

    assert document["progress_photos"] == []

    with zipfile.ZipFile(io.BytesIO(archive_bytes)) as archive:
        assert not any(name.startswith("photos/") for name in archive.namelist())


# ============================================
# CSV
# ============================================


def test_export_csv_workouts_and_measurements(client):
    account = make_account(client, "csvuser", "csv@example.com")
    headers = account["headers"]
    workout = create_program(client, headers)
    finish_workout(client, headers, workout["program_id"], workout["day_id"])

    for offset, weight in ((-3, 80), (-1, 79.5)):
        saved = client.post(
            "/users/measurements",
            json={"measured_date": day(offset), "weight": weight},
            headers=headers,
        )
        assert saved.status_code == 200, saved.text

    workouts = client.get(
        "/users/export/csv?type=workouts",
        headers=headers,
    )

    assert workouts.status_code == 200, workouts.text
    assert workouts.headers["content-type"].startswith("text/csv")
    assert "attachment" in workouts.headers["content-disposition"]
    assert workouts.content.startswith(b"\xef\xbb\xbf")

    workout_text = workouts.content.decode("utf-8-sig")
    workout_lines = workout_text.strip().split("\r\n")
    assert workout_lines[0].startswith(
        "session_id;started_at;finished_at;program;day;exercise;muscle_group;",
    )
    assert len(workout_lines) == 3  # заголовок + 2 подхода
    assert "Full Body;День A;Жим лёжа;chest;1;60;10;1" in workout_text
    assert "Full Body;День A;Жим лёжа;chest;2;60;;0" in workout_text

    measurements = client.get(
        "/users/export/csv?type=measurements",
        headers=headers,
    )

    assert measurements.status_code == 200, measurements.text
    measurement_lines = (
        measurements.content.decode("utf-8-sig").strip().split("\r\n")
    )
    assert measurement_lines[0] == (
        "measured_date;weight;chest;waist;hips;neck;arm;thigh;note"
    )
    # Замеры идут по возрастанию даты; целые числа без .0.
    assert measurement_lines[1].startswith(f"{day(-3)};80;")
    assert measurement_lines[2].startswith(f"{day(-1)};79.5;")

    invalid = client.get(
        "/users/export/csv?type=unknown",
        headers=headers,
    )
    assert invalid.status_code == 422


# ============================================
# ИМПОРТ
# ============================================


def test_import_merge_adds_data_and_keeps_existing(client):
    source = make_account(client, "source", "source@example.com")
    seed_full_account(client, source["headers"])
    archive_bytes = export_archive(client, source["headers"])

    target = make_account(client, "target", "target@example.com")
    headers = target["headers"]

    # У цели уже есть замер на ту же дату — его нельзя затирать.
    own_measurement = client.post(
        "/users/measurements",
        json={"measured_date": day(-5), "weight": 75},
        headers=headers,
    )
    assert own_measurement.status_code == 200, own_measurement.text

    response = client.post(
        "/users/import",
        files={"file": ("coach-backup.zip", archive_bytes, "application/zip")},
        data={"mode": "merge"},
        headers=headers,
    )

    assert response.status_code == 200, response.text
    result = response.json()
    assert result["mode"] == "merge"

    counts = result["counts"]
    # У цели уже была строка профиля (вес подтянулся из замера),
    # поэтому профиль дополнен пустыми полями, а не создан заново.
    assert counts["profile"] == 0
    assert counts["avatar"] == 1
    assert counts["workout_programs"] == 1
    assert counts["workout_sessions"] == 1
    assert counts["measurements"] == 1
    assert counts["nutrition_foods"] == 1
    assert counts["nutrition_entries"] == 2
    assert counts["nutrition_recipes"] == 1
    assert counts["nutrition_recipe_items"] == 1
    assert counts["nutrition_water"] == 1
    assert counts["nutrition_meal_templates"] == 1
    assert counts["nutrition_meal_template_items"] == 1
    assert counts["progress_photos"] == 1
    assert counts["calendar_events"] == 1

    assert result["skipped"]["measurements"] == 1
    assert result["skipped"]["avatar"] == 0

    # Профиль перенесён, вес синхронизирован с последним замером.
    profile = client.get("/users/profile", headers=headers).json()
    assert profile["age"] == 28
    assert profile["height"] == 180
    assert profile["weekly_workout_goal"] == 4
    assert profile["weight"] == 79
    assert profile["avatar_url"].startswith("/uploads/avatars/")
    avatar_name = profile["avatar_url"].rsplit("/", 1)[-1]
    assert (AVATAR_DIR / avatar_name).is_file()

    # Замеры: собственный на -5 сохранился, замер на -1 добавился.
    measurements = client.get(
        "/users/measurements",
        headers=headers,
    ).json()
    by_date = {item["measured_date"]: item for item in measurements}
    assert set(by_date) == {day(-5), day(-1)}
    assert by_date[day(-5)]["weight"] == 75
    assert by_date[day(-1)]["weight"] == 79

    programs = client.get("/training/programs", headers=headers).json()
    assert [program["name"] for program in programs] == ["Full Body"]

    history = client.get("/training/sessions", headers=headers).json()
    assert len(history) == 1

    events = client.get(
        f"/training/calendar/events?date_from={day(0)}&date_to={day(7)}",
        headers=headers,
    ).json()
    assert len(events) == 1
    assert events[0]["note"] == "Следующая тренировка"

    photos = client.get("/users/progress-photos", headers=headers)
    assert photos.status_code == 200
    assert len(photos.json()) == 1
    image = client.get(photos.json()[0]["image_url"], headers=headers)
    assert image.status_code == 200
    assert image.content == TINY_PNG

    # Продукты не задублировались: стартовые совпали, добавился только новый.
    foods = client.get("/training/nutrition/foods", headers=headers).json()
    assert len(foods) == len(STARTER_FOODS) + 1
    assert sum(
        food["name"] == "Протеиновый батончик" for food in foods
    ) == 1

    day_info = client.get(
        f"/training/nutrition/day?date={day(-1)}",
        headers=headers,
    ).json()
    assert day_info["targets"]["calories"] == 3000
    assert day_info["targets"]["water_goal_ml"] == 2500
    assert len(day_info["entries"]) == 2
    lunch = next(
        item for item in day_info["entries"] if item["meal_type"] == "lunch"
    )
    assert lunch["food_name"] == "Протеиновый батончик"
    assert lunch["food_id"] is not None
    dinner = next(
        item for item in day_info["entries"] if item["meal_type"] == "dinner"
    )
    assert dinner["recipe_id"] is not None
    assert dinner["calories"] == 285

    # Рецепт, вода и шаблон приёма пищи перенеслись вместе со ссылками.
    recipes = client.get("/training/nutrition/recipes", headers=headers).json()
    assert [recipe["name"] for recipe in recipes] == ["Батончиковый десерт"]
    assert recipes[0]["items"][0]["food_id"] is not None
    assert recipes[0]["totals"]["calories"] == 570

    water = client.get(
        f"/training/nutrition/water?date={day(-1)}",
        headers=headers,
    ).json()
    assert water["total_ml"] == 300
    assert water["goal_ml"] == 2500

    templates = client.get(
        "/training/nutrition/meal-templates",
        headers=headers,
    ).json()
    assert [template["name"] for template in templates] == ["Мой обед"]
    assert templates[0]["totals"]["calories"] == 380

    # Повторный merge не дублирует продукты, рецепты, воду и шаблоны.
    again = client.post(
        "/users/import",
        files={"file": ("coach-backup.zip", archive_bytes, "application/zip")},
        data={"mode": "merge"},
        headers=headers,
    )
    assert again.status_code == 200, again.text
    again_result = again.json()
    assert again_result["counts"]["nutrition_foods"] == 0
    assert again_result["counts"]["nutrition_recipes"] == 0
    assert again_result["counts"]["nutrition_water"] == 0
    assert again_result["counts"]["nutrition_meal_templates"] == 0
    assert again_result["skipped"]["nutrition_water"] == 1
    assert again_result["skipped"]["nutrition_meal_templates"] == 1
    assert again_result["skipped"]["measurements"] == 2
    assert again_result["skipped"]["avatar"] == 1
    assert len(
        client.get(
            "/training/nutrition/meal-templates",
            headers=headers,
        ).json()
    ) == 1
    assert len(
        client.get("/training/nutrition/recipes", headers=headers).json()
    ) == 1
    assert len(
        client.get("/users/measurements", headers=headers).json()
    ) == 2


def test_import_merge_keeps_existing_avatar_and_profile(client):
    source = make_account(client, "source", "source-avatar@example.com")
    seed_full_account(client, source["headers"])
    archive_bytes = export_archive(client, source["headers"])

    target = make_account(client, "target", "target-avatar@example.com")
    headers = target["headers"]

    saved = client.post(
        "/users/profile",
        json={
            "age": 40,
            "height": 170,
            "weight": 90,
            "sex": "female",
            "goal": "weight_loss",
            "custom_goal": None,
            "weekly_workout_goal": 2,
            "timezone": "Asia/Yekaterinburg",
        },
        headers=headers,
    )
    assert saved.status_code == 200, saved.text

    own_avatar = upload_avatar(client, headers)
    assert own_avatar.status_code == 200, own_avatar.text
    own_avatar_url = own_avatar.json()["avatar_url"]

    response = client.post(
        "/users/import",
        files={"file": ("coach-backup.zip", archive_bytes, "application/zip")},
        data={"mode": "merge"},
        headers=headers,
    )

    assert response.status_code == 200, response.text
    result = response.json()
    assert result["counts"]["avatar"] == 0
    assert result["skipped"]["avatar"] == 1
    assert result["skipped"]["nutrition_targets"] == 0

    profile = client.get("/users/profile", headers=headers).json()
    assert profile["age"] == 40
    assert profile["goal"] == "weight_loss"
    assert profile["weekly_workout_goal"] == 2
    assert profile["avatar_url"] == own_avatar_url

    old_avatar_name = own_avatar_url.rsplit("/", 1)[-1]
    assert (AVATAR_DIR / old_avatar_name).is_file()


def test_import_replace_removes_previous_data_and_files(client):
    source = make_account(client, "source", "source-replace@example.com")
    seed_full_account(client, source["headers"])
    archive_bytes = export_archive(client, source["headers"])

    target = make_account(client, "target", "target-replace@example.com")
    headers = target["headers"]

    # Данные, которые должны исчезнуть после replace.
    own_program = create_program(client, headers, name="Старая программа")
    finish_workout(
        client,
        headers,
        own_program["program_id"],
        own_program["day_id"],
    )
    own_measurement = client.post(
        "/users/measurements",
        json={"measured_date": day(-2), "weight": 70},
        headers=headers,
    )
    assert own_measurement.status_code == 200
    own_photo = upload_photo(
        client,
        headers,
        taken_date=day(-4),
        pose="back",
        note="Старое фото",
    )
    assert own_photo.status_code == 200
    own_avatar = upload_avatar(client, headers)
    assert own_avatar.status_code == 200

    with get_connection() as connection:
        old_photo_name = connection.execute(
            "SELECT file_name FROM progress_photos WHERE id = ?",
            (own_photo.json()["id"],),
        ).fetchone()["file_name"]
    old_photo_path = PROGRESS_DIR / old_photo_name
    assert old_photo_path.is_file()

    old_avatar_url = own_avatar.json()["avatar_url"]
    old_avatar_path = AVATAR_DIR / old_avatar_url.rsplit("/", 1)[-1]
    assert old_avatar_path.is_file()

    response = client.post(
        "/users/import",
        files={"file": ("coach-backup.zip", archive_bytes, "application/zip")},
        data={"mode": "replace"},
        headers=headers,
    )

    assert response.status_code == 200, response.text
    result = response.json()
    assert result["mode"] == "replace"
    assert result["counts"]["workout_programs"] == 1
    assert result["counts"]["workout_sessions"] == 1
    assert result["counts"]["measurements"] == 2
    assert result["counts"]["progress_photos"] == 1
    assert result["counts"]["avatar"] == 1
    assert result["counts"]["calendar_events"] == 1

    programs = client.get("/training/programs", headers=headers).json()
    assert [program["name"] for program in programs] == ["Full Body"]

    measurements = client.get("/users/measurements", headers=headers).json()
    assert {item["measured_date"] for item in measurements} == {
        day(-5),
        day(-1),
    }

    history = client.get("/training/sessions", headers=headers).json()
    assert len(history) == 1

    photos = client.get("/users/progress-photos", headers=headers).json()
    assert len(photos) == 1
    assert photos[0]["pose"] == "side"
    assert not old_photo_path.exists()

    profile = client.get("/users/profile", headers=headers).json()
    assert profile["age"] == 28
    assert profile["avatar_url"] != old_avatar_url
    assert not old_avatar_path.is_file()
    new_avatar_path = (
        AVATAR_DIR / profile["avatar_url"].rsplit("/", 1)[-1]
    )
    assert new_avatar_path.is_file()

    # Учётные данные не меняются: вход по прежнему паролю работает.
    login = client.post(
        "/auth/login",
        json={"email": target["email"], "password": target["password"]},
    )
    assert login.status_code == 200, login.text


def test_import_replace_with_empty_backup_clears_user_data(client):
    target = make_account(client, "target", "target-empty@example.com")
    headers = target["headers"]
    workout = create_program(client, headers)
    finish_workout(client, headers, workout["program_id"], workout["day_id"])
    upload_photo(client, headers)

    empty_backup = build_zip({"coach-backup.json": manifest_bytes()})

    response = client.post(
        "/users/import",
        files={"file": ("empty.zip", empty_backup, "application/zip")},
        data={"mode": "replace"},
        headers=headers,
    )

    assert response.status_code == 200, response.text
    assert client.get("/training/programs", headers=headers).json() == []
    assert client.get("/users/measurements", headers=headers).json() == []
    assert client.get("/users/progress-photos", headers=headers).json() == []
    assert client.get("/training/sessions", headers=headers).json() == []


# ============================================
# ВАЛИДАЦИЯ И ОШИБКИ
# ============================================


def post_import(client, headers, archive_bytes: bytes, mode: str = "merge"):
    return client.post(
        "/users/import",
        files={"file": ("backup.zip", archive_bytes, "application/zip")},
        data={"mode": mode},
        headers=headers,
    )


def test_import_validation_errors(client):
    account = make_account(client, "validator", "validator@example.com")
    headers = account["headers"]

    # Не ZIP.
    response = post_import(client, headers, b"this is not a zip")
    assert response.status_code == 400

    # Нет манифеста.
    response = post_import(
        client,
        headers,
        build_zip({"readme.txt": b"hello"}),
    )
    assert response.status_code == 400

    # Неверный формат.
    response = post_import(
        client,
        headers,
        build_zip({
            "coach-backup.json": json.dumps(
                {"format": "other", "version": 1},
            ).encode(),
        }),
    )
    assert response.status_code == 400

    # Неподдерживаемая версия.
    response = post_import(
        client,
        headers,
        build_zip({
            "coach-backup.json": json.dumps(
                {"format": "coach-backup", "version": 2},
            ).encode(),
        }),
    )
    assert response.status_code == 400

    # Битый JSON.
    response = post_import(
        client,
        headers,
        build_zip({"coach-backup.json": b"{not json"}),
    )
    assert response.status_code == 400

    # Недопустимый режим.
    response = post_import(
        client,
        headers,
        build_zip({"coach-backup.json": manifest_bytes()}),
        mode="overwrite",
    )
    assert response.status_code == 422

    # Некорректная дата замера.
    response = post_import(
        client,
        headers,
        build_zip({
            "coach-backup.json": manifest_bytes(
                measurements=[
                    {"measured_date": "not-a-date", "weight": 80},
                ],
            ),
        }),
    )
    assert response.status_code == 422

    # Замер без показателей.
    response = post_import(
        client,
        headers,
        build_zip({
            "coach-backup.json": manifest_bytes(
                measurements=[{"measured_date": day(-1)}],
            ),
        }),
    )
    assert response.status_code == 422

    # Фото без файла в архиве.
    response = post_import(
        client,
        headers,
        build_zip({
            "coach-backup.json": manifest_bytes(
                progress_photos=[
                    {
                        "taken_date": day(-1),
                        "pose": "front",
                        "note": "",
                        "file": "photos/missing.png",
                        "mime_type": "image/png",
                    },
                ],
            ),
        }),
    )
    assert response.status_code == 422

    # Попытка выйти за пределы архива.
    response = post_import(
        client,
        headers,
        build_zip({
            "coach-backup.json": manifest_bytes(
                progress_photos=[
                    {
                        "taken_date": day(-1),
                        "pose": "front",
                        "note": "",
                        "file": "../evil.png",
                        "mime_type": "image/png",
                    },
                ],
            ),
        }),
    )
    assert response.status_code == 422

    # Фото с недопустимым ракурсом.
    response = post_import(
        client,
        headers,
        build_zip({
            "coach-backup.json": manifest_bytes(
                progress_photos=[
                    {
                        "taken_date": day(-1),
                        "pose": "unknown",
                        "note": "",
                        "file": "photos/photo.png",
                        "mime_type": "image/png",
                    },
                ],
            ),
            "photos/photo.png": TINY_PNG,
        }),
    )
    assert response.status_code == 422

    # Аватар без допустимого MIME-типа.
    response = post_import(
        client,
        headers,
        build_zip({
            "coach-backup.json": manifest_bytes(
                profile={"avatar": "avatar/a.txt", "avatar_mime": "text/plain"},
            ),
            "avatar/a.txt": b"not an image",
        }),
    )
    assert response.status_code == 422

    # Неудачный импорт не должен создавать данные в аккаунте.
    assert client.get("/users/measurements", headers=headers).json() == []
    assert client.get("/users/progress-photos", headers=headers).json() == []


def test_import_rejects_invalid_extended_nutrition(client):
    account = make_account(client, "validator2", "validator2@example.com")
    headers = account["headers"]

    cases = [
        # Некорректный штрихкод продукта.
        {
            "nutrition": {
                "foods": [{
                    "id": 1,
                    "name": "Продукт",
                    "barcode": "abc",
                }],
            },
        },
        # Некорректная дата воды.
        {
            "nutrition": {
                "water_logs": [{
                    "entry_date": "14.12.2026",
                    "amount_ml": 250,
                }],
            },
        },
        # Рецепт без ингредиентов.
        {
            "nutrition": {
                "recipes": [{
                    "id": 1,
                    "name": "Пустой рецепт",
                    "servings": 1,
                    "items": [],
                }],
            },
        },
        # Дубли ID рецептов.
        {
            "nutrition": {
                "recipes": [
                    {
                        "id": 1,
                        "name": "Первый",
                        "servings": 1,
                        "items": [{
                            "name": "Продукт",
                            "amount_g": 100,
                        }],
                    },
                    {
                        "id": 1,
                        "name": "Второй",
                        "servings": 1,
                        "items": [{
                            "name": "Продукт",
                            "amount_g": 100,
                        }],
                    },
                ],
            },
        },
        # Недопустимый приём пищи в шаблоне.
        {
            "nutrition": {
                "meal_templates": [{
                    "name": "Шаблон",
                    "meal_type": "brunch",
                    "items": [{
                        "name": "Продукт",
                        "amount_g": 100,
                    }],
                }],
            },
        },
        # Пустой шаблон приёма пищи.
        {
            "nutrition": {
                "meal_templates": [{
                    "name": "Шаблон",
                    "meal_type": "lunch",
                    "items": [],
                }],
            },
        },
    ]

    for overrides in cases:
        response = post_import(
            client,
            headers,
            build_zip({"coach-backup.json": manifest_bytes(**overrides)}),
        )
        assert response.status_code == 422, (overrides, response.text)

    # Ни один неудачный импорт не создал данные.
    assert client.get("/training/nutrition/recipes", headers=headers).json() == []
    assert client.get(
        "/training/nutrition/meal-templates",
        headers=headers,
    ).json() == []


def test_import_old_nutrition_backup_without_new_fields(client):
    account = make_account(client, "oldbackup", "oldbackup@example.com")
    headers = account["headers"]

    # Манифест старого формата: без штрихкодов, воды, рецептов и шаблонов.
    archive = build_zip({
        "coach-backup.json": manifest_bytes(
            nutrition={
                "foods": [{
                    "id": 1,
                    "name": "Старый продукт",
                    "calories": 200,
                    "protein": 10,
                    "fat": 5,
                    "carbs": 20,
                }],
                "targets": {
                    "calories": 2500,
                    "protein": 150,
                    "fat": 80,
                    "carbs": 300,
                },
                "entries": [{
                    "food_id": 1,
                    "entry_date": day(-1),
                    "meal_type": "lunch",
                    "food_name": "Старый продукт",
                    "amount_g": 100,
                    "calories": 200,
                    "protein": 10,
                    "fat": 5,
                    "carbs": 20,
                }],
            },
        ),
    })

    response = post_import(client, headers, archive, mode="replace")
    assert response.status_code == 200, response.text
    counts = response.json()["counts"]
    assert counts["nutrition_foods"] == 1
    assert counts["nutrition_targets"] == 1
    assert counts["nutrition_entries"] == 1
    assert counts["nutrition_recipes"] == 0
    assert counts["nutrition_water"] == 0
    assert counts["nutrition_meal_templates"] == 0

    foods = client.get("/training/nutrition/foods", headers=headers).json()
    assert [food["name"] for food in foods] == ["Старый продукт"]
    assert foods[0]["barcode"] is None

    day_info = client.get(
        f"/training/nutrition/day?date={day(-1)}",
        headers=headers,
    ).json()
    assert day_info["targets"]["calories"] == 2500
    # Цель по воде получила значение по умолчанию.
    assert day_info["targets"]["water_goal_ml"] == 2000
    assert day_info["entries"][0]["food_id"] == foods[0]["id"]
    assert day_info["entries"][0]["recipe_id"] is None

    water = client.get(
        f"/training/nutrition/water?date={day(-1)}",
        headers=headers,
    ).json()
    assert water["total_ml"] == 0
    assert water["goal_ml"] == 2000
