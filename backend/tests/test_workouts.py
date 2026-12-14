# Программы, дни и упражнения.


def test_program_crud(client, account):
    headers = account["headers"]

    created = client.post(
        "/training/programs",
        json={"name": "Верх / Низ", "description": "Двухдневный сплит"},
        headers=headers,
    )

    assert created.status_code == 200
    program_id = created.json()["id"]

    listed = client.get("/training/programs", headers=headers)

    assert listed.status_code == 200
    assert [program["name"] for program in listed.json()] == ["Верх / Низ"]

    updated = client.patch(
        f"/training/programs/{program_id}",
        json={"name": "Верх / Низ 2.0"},
        headers=headers,
    )

    assert updated.status_code == 200

    refetched = client.get("/training/programs", headers=headers)
    assert refetched.json()[0]["name"] == "Верх / Низ 2.0"

    deleted = client.delete(
        f"/training/programs/{program_id}",
        headers=headers,
    )

    assert deleted.status_code == 200
    assert client.get("/training/programs", headers=headers).json() == []


def test_day_and_exercise_crud(client, account):
    headers = account["headers"]

    program_id = client.post(
        "/training/programs",
        json={"name": "Сплит"},
        headers=headers,
    ).json()["id"]

    day = client.post(
        f"/training/programs/{program_id}/days",
        json={"name": "День 1", "day_order": 1},
        headers=headers,
    )

    assert day.status_code == 200
    day_id = day.json()["id"]

    exercise = client.post(
        f"/training/days/{day_id}/exercises",
        json={
            "name": "Приседания",
            "muscle_group": "legs",
            "sets": 4,
            "reps": "6-8",
            "weight": 80,
            "rest_seconds": 120,
        },
        headers=headers,
    )

    assert exercise.status_code == 200
    exercise_id = exercise.json()["id"]

    exercises = client.get(
        f"/training/days/{day_id}/exercises",
        headers=headers,
    )

    assert exercises.status_code == 200
    assert exercises.json()[0]["sets"] == 4

    updated = client.patch(
        f"/training/exercises/{exercise_id}",
        json={"sets": 5, "weight": 85},
        headers=headers,
    )

    assert updated.status_code == 200
    assert updated.json()["sets"] == 5
    assert updated.json()["weight"] == 85

    assert client.delete(
        f"/training/exercises/{exercise_id}",
        headers=headers,
    ).status_code == 200
    assert client.delete(
        f"/training/days/{day_id}",
        headers=headers,
    ).status_code == 200


def test_unknown_program_returns_404(client, account):
    response = client.post(
        "/training/programs/999999/days",
        json={"name": "День"},
        headers=account["headers"],
    )

    assert response.status_code == 404


def test_user_data_is_isolated(client, account, workout):
    # Второй пользователь не должен видеть программы первого.
    second_password = "StrongPass456"

    registration = client.post(
        "/auth/register",
        json={
            "nickname": "second_user",
            "email": "second.user@example.com",
            "password": second_password,
            "confirm_password": second_password,
        },
    )
    assert registration.status_code == 200

    token = client.post(
        "/auth/login",
        json={
            "email": "second.user@example.com",
            "password": second_password,
        },
    ).json()["access_token"]

    second_headers = {"Authorization": f"Bearer {token}"}

    assert client.get("/training/programs", headers=second_headers).json() == []

    forbidden = client.get(
        f"/training/days/{workout['day_id']}/exercises",
        headers=second_headers,
    )
    assert forbidden.status_code == 404
