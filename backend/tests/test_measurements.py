# Вес и замеры тела: CRUD, валидация, изоляция и синхронизация с профилем.

from datetime import date, timedelta

from training.database import get_connection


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
    return {"Authorization": f"Bearer {token}"}


def test_measurements_empty_for_new_user(client, account):
    response = client.get(
        "/users/measurements",
        headers=account["headers"],
    )

    assert response.status_code == 200
    assert response.json() == []


def test_create_list_and_order_measurements(client, account):
    headers = account["headers"]

    first = client.post(
        "/users/measurements",
        json={
            "measured_date": day(-7),
            "weight": 80.5,
            "chest": 102,
            "waist": 86.5,
            "note": "  утро  ",
        },
        headers=headers,
    )
    assert first.status_code == 200, first.text
    created = first.json()
    assert created["weight"] == 80.5
    assert created["chest"] == 102
    assert created["waist"] == 86.5
    assert created["note"] == "утро"
    assert created["arm"] is None

    second = client.post(
        "/users/measurements",
        json={"measured_date": day(-1), "weight": 79.8, "hips": 98},
        headers=headers,
    )
    assert second.status_code == 200, second.text

    listed = client.get("/users/measurements", headers=headers)
    assert listed.status_code == 200
    items = listed.json()
    assert [item["measured_date"] for item in items] == [day(-1), day(-7)]
    assert items[0]["weight"] == 79.8
    assert items[1]["note"] == "утро"


def test_duplicate_date_returns_conflict(client, account):
    headers = account["headers"]
    payload = {"measured_date": day(-2), "weight": 80}

    assert (
        client.post("/users/measurements", json=payload, headers=headers).status_code
        == 200
    )

    duplicate = client.post(
        "/users/measurements",
        json={"measured_date": day(-2), "waist": 85},
        headers=headers,
    )

    assert duplicate.status_code == 409


def test_measurement_needs_at_least_one_value(client, account):
    response = client.post(
        "/users/measurements",
        json={"measured_date": day(-1), "note": "только заметка"},
        headers=account["headers"],
    )

    assert response.status_code == 422


def test_measurement_validates_ranges_and_date(client, account):
    headers = account["headers"]

    too_light = client.post(
        "/users/measurements",
        json={"measured_date": day(-1), "weight": 5},
        headers=headers,
    )
    assert too_light.status_code == 422

    huge_waist = client.post(
        "/users/measurements",
        json={"measured_date": day(-1), "waist": 500},
        headers=headers,
    )
    assert huge_waist.status_code == 422

    future = client.post(
        "/users/measurements",
        json={"measured_date": day(10), "weight": 80},
        headers=headers,
    )
    assert future.status_code == 422

    bad_format = client.post(
        "/users/measurements",
        json={"measured_date": "17.12.2026", "weight": 80},
        headers=headers,
    )
    assert bad_format.status_code == 422

    # Сегодняшняя дата и вчерашняя допустимы.
    today = client.post(
        "/users/measurements",
        json={"measured_date": day(0), "weight": 80},
        headers=headers,
    )
    assert today.status_code == 200


def test_profile_weight_follows_latest_measurement(client, account):
    headers = account["headers"]

    client.post(
        "/users/profile",
        json={"weight": 90, "goal": "muscle_gain"},
        headers=headers,
    )

    older = client.post(
        "/users/measurements",
        json={"measured_date": day(-5), "weight": 82.4},
        headers=headers,
    )
    assert older.status_code == 200
    assert client.get("/users/profile", headers=headers).json()["weight"] == 82.4

    latest = client.post(
        "/users/measurements",
        json={"measured_date": day(-1), "weight": 80.2},
        headers=headers,
    )
    assert latest.status_code == 200
    assert client.get("/users/profile", headers=headers).json()["weight"] == 80.2

    # Правка старого замера не перебивает актуальный вес.
    patched = client.patch(
        f"/users/measurements/{older.json()['id']}",
        json={"weight": 83},
        headers=headers,
    )
    assert patched.status_code == 200
    assert client.get("/users/profile", headers=headers).json()["weight"] == 80.2

    # Удаление последнего замера возвращает предыдущий вес.
    deleted = client.delete(
        f"/users/measurements/{latest.json()['id']}",
        headers=headers,
    )
    assert deleted.status_code == 200
    assert client.get("/users/profile", headers=headers).json()["weight"] == 83


def test_update_measurement_and_clear_fields(client, account):
    headers = account["headers"]

    first = client.post(
        "/users/measurements",
        json={"measured_date": day(-4), "weight": 81, "waist": 86},
        headers=headers,
    ).json()
    client.post(
        "/users/measurements",
        json={"measured_date": day(-2), "weight": 80},
        headers=headers,
    )

    patched = client.patch(
        f"/users/measurements/{first['id']}",
        json={"waist": 84.5, "note": "после отпуска", "measured_date": day(-5)},
        headers=headers,
    )
    assert patched.status_code == 200, patched.text
    assert patched.json()["waist"] == 84.5
    assert patched.json()["note"] == "после отпуска"
    assert patched.json()["measured_date"] == day(-5)
    assert patched.json()["weight"] == 81

    cleared = client.patch(
        f"/users/measurements/{first['id']}",
        json={"weight": None},
        headers=headers,
    )
    assert cleared.status_code == 200
    assert cleared.json()["weight"] is None
    assert cleared.json()["waist"] == 84.5

    # Перенос на занятую дату — конфликт.
    conflict = client.patch(
        f"/users/measurements/{first['id']}",
        json={"measured_date": day(-2)},
        headers=headers,
    )
    assert conflict.status_code == 409

    # Нельзя убрать все числовые показатели.
    empty = client.patch(
        f"/users/measurements/{first['id']}",
        json={"waist": None},
        headers=headers,
    )
    assert empty.status_code == 422

    # Пустая дата запрещена.
    no_date = client.patch(
        f"/users/measurements/{first['id']}",
        json={"measured_date": None},
        headers=headers,
    )
    assert no_date.status_code == 422


def test_delete_measurement(client, account):
    headers = account["headers"]
    created = client.post(
        "/users/measurements",
        json={"measured_date": day(-1), "weight": 80},
        headers=headers,
    ).json()

    deleted = client.delete(
        f"/users/measurements/{created['id']}",
        headers=headers,
    )
    assert deleted.status_code == 200
    assert client.get("/users/measurements", headers=headers).json() == []

    again = client.delete(
        f"/users/measurements/{created['id']}",
        headers=headers,
    )
    assert again.status_code == 404


def test_measurements_isolated_between_users(client, account):
    other_headers = make_account(
        client,
        "measure_other",
        "measure.other@example.com",
    )

    created = client.post(
        "/users/measurements",
        json={"measured_date": day(-1), "weight": 70},
        headers=account["headers"],
    ).json()

    assert client.get("/users/measurements", headers=other_headers).json() == []

    patch_response = client.patch(
        f"/users/measurements/{created['id']}",
        json={"weight": 60},
        headers=other_headers,
    )
    assert patch_response.status_code == 404

    delete_response = client.delete(
        f"/users/measurements/{created['id']}",
        headers=other_headers,
    )
    assert delete_response.status_code == 404

    # Данные владельца не изменились.
    own = client.get("/users/measurements", headers=account["headers"]).json()
    assert own[0]["weight"] == 70


def test_measurements_date_filters(client, account):
    headers = account["headers"]

    for offset in (-10, -5, -1):
        response = client.post(
            "/users/measurements",
            json={"measured_date": day(offset), "weight": 80 + offset / 10},
            headers=headers,
        )
        assert response.status_code == 200

    ranged = client.get(
        f"/users/measurements?date_from={day(-6)}&date_to={day(-2)}",
        headers=headers,
    )
    assert ranged.status_code == 200
    assert [item["measured_date"] for item in ranged.json()] == [day(-5)]

    invalid = client.get(
        "/users/measurements?date_from=вчера",
        headers=headers,
    )
    assert invalid.status_code == 422


def test_delete_account_removes_measurements(client, account):
    created = client.post(
        "/users/measurements",
        json={"measured_date": day(-1), "weight": 80},
        headers=account["headers"],
    )
    assert created.status_code == 200

    deleted = client.post(
        "/auth/account/delete",
        json={"password": account["password"]},
        headers=account["headers"],
    )
    assert deleted.status_code == 200

    with get_connection() as connection:
        left = connection.execute(
            "SELECT COUNT(*) AS count FROM body_measurements"
        ).fetchone()["count"]

    assert left == 0
