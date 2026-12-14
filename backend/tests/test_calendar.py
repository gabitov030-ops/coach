# Календарь запланированных тренировок.

EVENT_DATE = "2026-12-14"


def create_event(client, headers, workout, **overrides):
    payload = {
        "program_id": workout["program_id"],
        "day_id": workout["day_id"],
        "scheduled_date": EVENT_DATE,
        "note": "Тестовая запись",
    }
    payload.update(overrides)

    response = client.post(
        "/training/calendar/events",
        json=payload,
        headers=headers,
    )

    assert response.status_code == 200, response.text

    return response.json()


def test_calendar_event_crud(client, account, workout):
    headers = account["headers"]

    event = create_event(client, headers, workout)

    assert event["program_name"] == "Тестовая программа"
    assert event["day_name"] == "День 1"
    assert event["is_completed"] == 0

    listed = client.get(
        f"/training/calendar/events?date_from={EVENT_DATE}&date_to={EVENT_DATE}",
        headers=headers,
    )

    assert listed.status_code == 200
    assert len(listed.json()) == 1
    assert listed.json()[0]["note"] == "Тестовая запись"

    moved = client.patch(
        f"/training/calendar/events/{event['id']}",
        json={"scheduled_date": "2026-12-16", "note": "Перенос"},
        headers=headers,
    )

    assert moved.status_code == 200
    assert moved.json()["scheduled_date"] == "2026-12-16"
    assert moved.json()["note"] == "Перенос"

    old_range = client.get(
        f"/training/calendar/events?date_from={EVENT_DATE}&date_to={EVENT_DATE}",
        headers=headers,
    )
    assert old_range.json() == []

    deleted = client.delete(
        f"/training/calendar/events/{event['id']}",
        headers=headers,
    )

    assert deleted.status_code == 200

    empty = client.get(
        "/training/calendar/events?date_from=2026-12-01&date_to=2026-12-31",
        headers=headers,
    )
    assert empty.json() == []


def test_calendar_rejects_bad_dates(client, account, workout):
    headers = account["headers"]

    bad_create = client.post(
        "/training/calendar/events",
        json={
            "program_id": workout["program_id"],
            "day_id": workout["day_id"],
            "scheduled_date": "14.12.2026",
        },
        headers=headers,
    )

    bad_range = client.get(
        "/training/calendar/events?date_from=2026-12-20&date_to=2026-12-10",
        headers=headers,
    )

    assert bad_create.status_code == 422
    assert bad_range.status_code == 422


def test_calendar_rejects_foreign_day(client, account, workout):
    second_password = "StrongPass456"

    client.post(
        "/auth/register",
        json={
            "nickname": "calendar_user",
            "email": "calendar.user@example.com",
            "password": second_password,
            "confirm_password": second_password,
        },
    )

    token = client.post(
        "/auth/login",
        json={
            "email": "calendar.user@example.com",
            "password": second_password,
        },
    ).json()["access_token"]

    response = client.post(
        "/training/calendar/events",
        json={
            "program_id": workout["program_id"],
            "day_id": workout["day_id"],
            "scheduled_date": EVENT_DATE,
        },
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 404
