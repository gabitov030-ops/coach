# Шаблоны тренировочных программ: каталог и создание копии.

from training.templates import (
    LEVELS,
    MUSCLE_GROUPS,
    PROGRAM_TEMPLATES,
)


def register_second_user(client):
    email = "second.templates@example.com"
    password = "StrongPass456"

    registered = client.post(
        "/auth/register",
        json={
            "nickname": "second_templates",
            "email": email,
            "password": password,
            "confirm_password": password,
        },
    )
    assert registered.status_code == 200, registered.text

    logged_in = client.post(
        "/auth/login",
        json={"email": email, "password": password},
    )
    assert logged_in.status_code == 200, logged_in.text
    token = logged_in.json()["access_token"]

    return {"Authorization": f"Bearer {token}"}


def test_program_templates_catalog_is_valid():
    assert len(PROGRAM_TEMPLATES) >= 12
    ids = [template["id"] for template in PROGRAM_TEMPLATES]
    assert len(ids) == len(set(ids)), "id шаблонов должны быть уникальны"

    titles = [template["title"] for template in PROGRAM_TEMPLATES]
    assert len(titles) == len(set(titles)), "названия шаблонов должны быть уникальны"

    # В каталоге есть планы для каждого уровня подготовки.
    assert {template["level"] for template in PROGRAM_TEMPLATES} == set(LEVELS)

    for template in PROGRAM_TEMPLATES:
        assert template["id"]
        assert template["title"].strip()
        assert template["description"].strip()
        assert template["level"] in LEVELS
        assert len(template["days"]) >= 1

        for day in template["days"]:
            assert day["name"].strip()
            assert len(day["exercises"]) >= 1

            for exercise in day["exercises"]:
                assert 1 <= len(exercise["name"]) <= 100
                assert exercise["muscle_group"] in MUSCLE_GROUPS
                assert 1 <= exercise["sets"] <= 20
                assert 1 <= len(exercise["reps"]) <= 20
                assert 0 <= exercise["rest_seconds"] <= 600


def test_program_templates_require_auth(client):
    assert client.get("/training/program-templates").status_code == 401
    assert (
        client.post("/training/program-templates/full-body-3/apply")
        .status_code
        == 401
    )


def test_list_program_templates(client, account):
    response = client.get(
        "/training/program-templates",
        headers=account["headers"],
    )

    assert response.status_code == 200
    templates = response.json()
    assert len(templates) == len(PROGRAM_TEMPLATES)

    first = templates[0]
    assert first["id"] == "full-body-3"
    assert first["days_per_week"] == len(first["days"])
    assert first["level"] in LEVELS
    assert first["days"][0]["exercises"][0]["name"] == "Приседания со штангой"
    # Вес в шаблонах не задан: пользователь подбирает его сам.
    assert "weight" not in first["days"][0]["exercises"][0]


def test_apply_template_creates_program_copy(client, account):
    headers = account["headers"]

    applied = client.post(
        "/training/program-templates/upper-lower-4/apply",
        headers=headers,
    )

    assert applied.status_code == 201, applied.text
    created = applied.json()
    assert created["template_id"] == "upper-lower-4"
    assert created["name"] == "Верх / Низ · 4 дня"
    assert created["days_count"] == 4

    programs = client.get("/training/programs", headers=headers).json()
    assert [program["id"] for program in programs] == [created["id"]]
    assert programs[0]["description"].startswith("Две тренировки верха")

    days = client.get(
        f"/training/programs/{created['id']}/days",
        headers=headers,
    ).json()
    assert [day["name"] for day in days] == [
        "Верх A",
        "Низ A",
        "Верх B",
        "Низ B",
    ]
    assert [day["day_order"] for day in days] == [1, 2, 3, 4]

    exercises = client.get(
        f"/training/days/{days[0]['id']}/exercises",
        headers=headers,
    ).json()
    assert [exercise["name"] for exercise in exercises][:2] == [
        "Жим лёжа",
        "Тяга штанги в наклоне",
    ]
    assert [exercise["exercise_order"] for exercise in exercises] == [
        1,
        2,
        3,
        4,
        5,
        6,
    ]
    assert exercises[0]["muscle_group"] == "chest"
    assert exercises[0]["sets"] == 4
    assert exercises[0]["reps"] == "6-8"
    assert exercises[0]["rest_seconds"] == 150
    assert exercises[0]["weight"] is None


def test_apply_advanced_six_day_template(client, account):
    headers = account["headers"]

    applied = client.post(
        "/training/program-templates/ppl-6/apply",
        headers=headers,
    )

    assert applied.status_code == 201, applied.text
    created = applied.json()
    assert created["template_id"] == "ppl-6"
    assert created["name"] == "Push / Pull / Legs · 6 дней"
    assert created["days_count"] == 6
    assert created["exercises_count"] == 36

    days = client.get(
        f"/training/programs/{created['id']}/days",
        headers=headers,
    ).json()
    assert [day["name"] for day in days] == [
        "Push A",
        "Pull A",
        "Legs A",
        "Push B",
        "Pull B",
        "Legs B",
    ]
    assert [day["day_order"] for day in days] == [1, 2, 3, 4, 5, 6]

    exercises = client.get(
        f"/training/days/{days[0]['id']}/exercises",
        headers=headers,
    ).json()
    assert len(exercises) == 6
    assert exercises[0]["name"] == "Жим штанги лёжа"
    assert exercises[0]["sets"] == 5
    assert exercises[0]["reps"] == "5"


def test_apply_template_with_custom_name_and_validation(client, account):
    headers = account["headers"]

    applied = client.post(
        "/training/program-templates/home-bodyweight/apply",
        json={"name": "  Дом на неделе  "},
        headers=headers,
    )

    assert applied.status_code == 201, applied.text
    assert applied.json()["name"] == "Дом на неделе"

    blank = client.post(
        "/training/program-templates/home-bodyweight/apply",
        json={"name": "   "},
        headers=headers,
    )
    assert blank.status_code == 422

    too_long = client.post(
        "/training/program-templates/home-bodyweight/apply",
        json={"name": "П" * 101},
        headers=headers,
    )
    assert too_long.status_code == 422


def test_unknown_template_returns_404(client, account):
    response = client.post(
        "/training/program-templates/does-not-exist/apply",
        headers=account["headers"],
    )

    assert response.status_code == 404
    assert (
        client.get(
            "/training/programs",
            headers=account["headers"],
        ).json()
        == []
    )


def test_applied_copy_is_isolated_from_template_and_other_users(
    client,
    account,
):
    headers = account["headers"]

    first = client.post(
        "/training/program-templates/push-pull-legs/apply",
        headers=headers,
    ).json()
    days = client.get(
        f"/training/programs/{first['id']}/days",
        headers=headers,
    ).json()
    exercises = client.get(
        f"/training/days/{days[0]['id']}/exercises",
        headers=headers,
    ).json()

    # Меняем копию: название упражнения и вес.
    updated = client.patch(
        f"/training/exercises/{exercises[0]['id']}",
        json={"name": "Жим штанги лёжа (моя техника)", "weight": 80},
        headers=headers,
    )
    assert updated.status_code == 200, updated.text

    # Повторное применение даёт новую чистую копию из шаблона.
    second = client.post(
        "/training/program-templates/push-pull-legs/apply",
        headers=headers,
    ).json()
    assert second["id"] != first["id"]
    second_days = client.get(
        f"/training/programs/{second['id']}/days",
        headers=headers,
    ).json()
    second_exercises = client.get(
        f"/training/days/{second_days[0]['id']}/exercises",
        headers=headers,
    ).json()
    assert second_exercises[0]["name"] == "Жим штанги лёжа"
    assert second_exercises[0]["weight"] is None

    # Другой пользователь не видит чужие программы.
    second_headers = register_second_user(client)
    assert client.get("/training/programs", headers=second_headers).json() == []

    foreign_days = client.get(
        f"/training/programs/{first['id']}/days",
        headers=second_headers,
    )
    assert foreign_days.status_code == 404

    own = client.post(
        "/training/program-templates/home-bodyweight/apply",
        headers=second_headers,
    )
    assert own.status_code == 201
    assert own.json()["id"] not in (first["id"], second["id"])
