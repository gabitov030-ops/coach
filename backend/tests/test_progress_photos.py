# Фото прогресса: приватная галерея, загрузка, метаданные и изоляция.

import base64
from datetime import date, timedelta

from training.config import UPLOADS_DIR
from training.database import get_connection

# Минимальный валидный PNG 1x1 (прозрачный пиксель).
TINY_PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk"
    "YPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="
)

PROGRESS_DIR = UPLOADS_DIR.parent / "progress_photos"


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
        "headers": {"Authorization": f"Bearer {token}"},
        "password": password,
    }


def upload_photo(
    client,
    headers: dict,
    *,
    taken_date: str | None = None,
    pose: str = "front",
    note: str = "",
    content: bytes = TINY_PNG,
    filename: str = "photo.png",
    content_type: str = "image/png",
):
    return client.post(
        "/users/progress-photos",
        files={"file": (filename, content, content_type)},
        data={
            "taken_date": taken_date or day(),
            "pose": pose,
            "note": note,
        },
        headers=headers,
    )


def test_progress_photos_empty_for_new_user(client, account):
    response = client.get("/users/progress-photos", headers=account["headers"])

    assert response.status_code == 200
    assert response.json() == []


def test_progress_photo_upload_list_and_private_image(client, account):
    headers = account["headers"]

    uploaded = upload_photo(
        client,
        headers,
        taken_date=day(-5),
        pose="side",
        note="  Утром  ",
    )

    assert uploaded.status_code == 200, uploaded.text
    photo = uploaded.json()

    assert photo["taken_date"] == day(-5)
    assert photo["pose"] == "side"
    assert photo["note"] == "Утром"
    assert photo["image_url"] == f"/users/progress-photos/{photo['id']}/image"

    # Файл лежит в приватной папке вне /uploads и не раздаётся статикой.
    with get_connection() as connection:
        row = connection.execute(
            "SELECT file_name FROM progress_photos WHERE id = ?",
            (photo["id"],),
        ).fetchone()

    assert row is not None
    assert (PROGRESS_DIR / row["file_name"]).is_file()
    assert "file_name" not in photo

    public_attempt = client.get(f"/uploads/progress_photos/{row['file_name']}")
    assert public_attempt.status_code == 404
    assert client.get(f"/uploads/progress/{row['file_name']}").status_code == 404

    listed = client.get("/users/progress-photos", headers=headers)
    assert listed.status_code == 200
    assert [item["id"] for item in listed.json()] == [photo["id"]]

    image = client.get(photo["image_url"], headers=headers)
    assert image.status_code == 200
    assert image.headers["content-type"].startswith("image/png")
    assert image.content == TINY_PNG

    # Без токена фото недоступно.
    anonymous = client.get(photo["image_url"])
    assert anonymous.status_code in (401, 403)

    # Другой пользователь не видит ни список, ни само фото.
    stranger = make_account(client, "stranger", "stranger.photos@example.com")

    stranger_list = client.get(
        "/users/progress-photos",
        headers=stranger["headers"],
    )
    assert stranger_list.status_code == 200
    assert stranger_list.json() == []

    stranger_image = client.get(photo["image_url"], headers=stranger["headers"])
    assert stranger_image.status_code == 404


def test_progress_photo_upload_validation(client, account):
    headers = account["headers"]

    def expect(data_overrides: dict | None = None, **kwargs):
        return upload_photo(client, headers, **(kwargs | (data_overrides or {})))

    assert expect(content_type="text/plain", filename="note.txt").status_code == 400
    assert expect(content=b"").status_code == 400
    assert expect(taken_date="17.12.2026").status_code == 422
    assert expect(taken_date=day(2)).status_code == 422
    assert expect(taken_date="1999-12-31").status_code == 422
    assert expect(pose="top").status_code == 422
    assert expect(note="я" * 301).status_code == 422

    # После ошибок в списке ничего не появилось.
    listed = client.get("/users/progress-photos", headers=headers)
    assert listed.status_code == 200
    assert listed.json() == []

    # Пропущенная дата тоже отклоняется.
    missing_date = client.post(
        "/users/progress-photos",
        files={"file": ("photo.png", TINY_PNG, "image/png")},
        data={"pose": "front"},
        headers=headers,
    )
    assert missing_date.status_code == 422


def test_progress_photo_update_and_delete(client, account):
    headers = account["headers"]
    stranger = make_account(client, "other", "other.photos@example.com")

    created = upload_photo(client, headers, taken_date=day(-3))
    assert created.status_code == 200
    photo_id = created.json()["id"]

    updated = client.patch(
        f"/users/progress-photos/{photo_id}",
        json={
            "taken_date": day(-10),
            "pose": "back",
            "note": "После тренировки",
        },
        headers=headers,
    )
    assert updated.status_code == 200, updated.text
    body = updated.json()
    assert body["taken_date"] == day(-10)
    assert body["pose"] == "back"
    assert body["note"] == "После тренировки"

    # Пустой PATCH возвращает текущие данные.
    same = client.patch(
        f"/users/progress-photos/{photo_id}",
        json={},
        headers=headers,
    )
    assert same.status_code == 200
    assert same.json()["pose"] == "back"

    # Некорректные значения отклоняются.
    assert client.patch(
        f"/users/progress-photos/{photo_id}",
        json={"pose": "top"},
        headers=headers,
    ).status_code == 422
    assert client.patch(
        f"/users/progress-photos/{photo_id}",
        json={"taken_date": day(2)},
        headers=headers,
    ).status_code == 422
    assert client.patch(
        f"/users/progress-photos/{photo_id}",
        json={"taken_date": None},
        headers=headers,
    ).status_code == 422
    assert client.patch(
        f"/users/progress-photos/{photo_id}",
        json={"note": "я" * 301},
        headers=headers,
    ).status_code == 422

    # Чужой пользователь не может менять и удалять фото.
    assert client.patch(
        f"/users/progress-photos/{photo_id}",
        json={"pose": "front"},
        headers=stranger["headers"],
    ).status_code == 404
    assert client.delete(
        f"/users/progress-photos/{photo_id}",
        headers=stranger["headers"],
    ).status_code == 404

    with get_connection() as connection:
        stored = connection.execute(
            "SELECT file_name FROM progress_photos WHERE id = ?",
            (photo_id,),
        ).fetchone()

    assert stored is not None
    photo_path = PROGRESS_DIR / stored["file_name"]
    assert photo_path.is_file()

    deleted = client.delete(
        f"/users/progress-photos/{photo_id}",
        headers=headers,
    )
    assert deleted.status_code == 200
    assert not photo_path.exists()

    assert client.get(
        f"/users/progress-photos/{photo_id}/image",
        headers=headers,
    ).status_code == 404
    assert client.get("/users/progress-photos", headers=headers).json() == []

    # Повторное удаление — 404.
    assert client.delete(
        f"/users/progress-photos/{photo_id}",
        headers=headers,
    ).status_code == 404


def test_progress_photos_order_and_pose_filter(client, account):
    headers = account["headers"]

    first = upload_photo(client, headers, taken_date=day(-20), pose="front")
    second = upload_photo(client, headers, taken_date=day(-5), pose="front")
    third = upload_photo(client, headers, taken_date=day(-10), pose="back")

    assert first.status_code == 200
    assert second.status_code == 200
    assert third.status_code == 200
    second_id = second.json()["id"]

    # Можно несколько фото за один день: уникальности по дате нет.
    same_day = upload_photo(client, headers, taken_date=day(-5), pose="side")
    assert same_day.status_code == 200

    listed = client.get("/users/progress-photos", headers=headers).json()
    assert [item["id"] for item in listed] == [
        same_day.json()["id"],
        second_id,
        third.json()["id"],
        first.json()["id"],
    ]

    front_only = client.get(
        "/users/progress-photos?pose=front",
        headers=headers,
    )
    assert front_only.status_code == 200
    assert {item["pose"] for item in front_only.json()} == {"front"}
    assert [item["id"] for item in front_only.json()] == [
        second_id,
        first.json()["id"],
    ]

    invalid_filter = client.get(
        "/users/progress-photos?pose=top",
        headers=headers,
    )
    assert invalid_filter.status_code == 422


def test_delete_account_removes_progress_photos(client, account):
    headers = account["headers"]

    created = upload_photo(client, headers, taken_date=day(-1))
    assert created.status_code == 200
    photo_id = created.json()["id"]
    image_url = created.json()["image_url"]

    with get_connection() as connection:
        row = connection.execute(
            "SELECT file_name FROM progress_photos WHERE id = ?",
            (photo_id,),
        ).fetchone()

    assert row is not None
    photo_path = PROGRESS_DIR / row["file_name"]
    assert photo_path.is_file()

    deleted = client.post(
        "/auth/account/delete",
        json={"password": account["password"]},
        headers=headers,
    )
    assert deleted.status_code == 200, deleted.text

    assert not photo_path.exists()

    with get_connection() as connection:
        assert connection.execute(
            "SELECT COUNT(*) FROM progress_photos WHERE id = ?",
            (photo_id,),
        ).fetchone()[0] == 0
