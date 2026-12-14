# Полный цикл тренировки: старт, подходы, завершение, история и статистика.


def start_session(client, account, workout):
    response = client.post(
        "/training/sessions/start",
        json={
            "program_id": workout["program_id"],
            "day_id": workout["day_id"],
        },
        headers=account["headers"],
    )

    assert response.status_code == 200, response.text

    return response.json()["session_id"]


def test_full_workout_flow(client, account, workout):
    headers = account["headers"]

    assert client.get(
        "/training/sessions/active",
        headers=headers,
    ).json() is None

    session_id = start_session(client, account, workout)

    # Вторую активную тренировку начать нельзя.
    duplicate = client.post(
        "/training/sessions/start",
        json={
            "program_id": workout["program_id"],
            "day_id": workout["day_id"],
        },
        headers=headers,
    )
    assert duplicate.status_code == 400

    active = client.get("/training/sessions/active", headers=headers)
    assert active.status_code == 200
    assert active.json()["id"] == session_id

    details = client.get(
        f"/training/sessions/{session_id}",
        headers=headers,
    )

    assert details.status_code == 200

    session_details = details.json()
    assert len(session_details["exercises"]) == 1

    exercise = session_details["exercises"][0]
    assert len(exercise["sets"]) == 3

    first_set_id = exercise["sets"][0]["id"]

    draft = client.patch(
        f"/training/sets/{first_set_id}/draft",
        json={"weight": 55, "reps": 10},
        headers=headers,
    )

    assert draft.status_code == 200
    assert draft.json()["weight"] == 55

    completed = client.patch(
        f"/training/sets/{first_set_id}/complete",
        params={"weight": 60, "reps": 10},
        headers=headers,
    )

    assert completed.status_code == 200
    assert completed.json()["is_completed"] is True

    finished = client.patch(
        f"/training/sessions/{session_id}/finish",
        headers=headers,
    )

    assert finished.status_code == 200
    assert finished.json()["status"] == "completed"

    history = client.get("/training/sessions", headers=headers)

    assert history.status_code == 200
    assert len(history.json()) == 1
    assert history.json()[0]["id"] == session_id

    statistics = client.get("/training/statistics", headers=headers)

    assert statistics.status_code == 200
    assert statistics.json()["completed_workouts"] == 1
    assert statistics.json()["completed_sets"] == 1
    assert statistics.json()["total_volume_kg"] == 600

    # После завершения можно начать новую тренировку.
    second_session_id = start_session(client, account, workout)
    assert second_session_id != session_id


def test_empty_day_cannot_be_started(client, account):
    headers = account["headers"]

    program_id = client.post(
        "/training/programs",
        json={"name": "Пустая программа"},
        headers=headers,
    ).json()["id"]

    day_id = client.post(
        f"/training/programs/{program_id}/days",
        json={"name": "Пустой день"},
        headers=headers,
    ).json()["id"]

    response = client.post(
        "/training/sessions/start",
        json={"program_id": program_id, "day_id": day_id},
        headers=headers,
    )

    assert response.status_code == 400


def test_set_must_belong_to_active_session(client, account, workout):
    start_session(client, account, workout)

    response = client.patch(
        "/training/sets/999999/complete",
        params={"weight": 60, "reps": 10},
        headers=account["headers"],
    )

    assert response.status_code == 404
