# Профиль пользователя и аватар.

import base64

# Минимальный валидный PNG 1x1 (прозрачный пиксель).
TINY_PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk"
    "YPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="
)


def test_profile_is_empty_for_new_user(client, account):
    response = client.get("/users/profile", headers=account["headers"])

    assert response.status_code == 200
    assert response.json()["age"] is None
    assert response.json()["goal"] == "muscle_gain"


def test_profile_can_be_saved_and_read(client, account):
    headers = account["headers"]

    saved = client.post(
        "/users/profile",
        json={
            "age": 28,
            "height": 182,
            "weight": 81.5,
            "sex": "male",
            "goal": "muscle_gain",
            "timezone": "Europe/Moscow",
        },
        headers=headers,
    )

    assert saved.status_code == 200

    profile = client.get("/users/profile", headers=headers)

    assert profile.status_code == 200
    assert profile.json()["age"] == 28
    assert profile.json()["height"] == 182
    assert profile.json()["weight"] == 81.5


def test_profile_validates_values(client, account):
    response = client.post(
        "/users/profile",
        json={"age": 10, "height": 300, "weight": -5},
        headers=account["headers"],
    )

    assert response.status_code == 422


def test_avatar_upload_and_delete(client, account):
    headers = account["headers"]

    upload = client.post(
        "/users/profile/avatar",
        files={"file": ("avatar.png", TINY_PNG, "image/png")},
        headers=headers,
    )

    assert upload.status_code == 200

    avatar_url = upload.json()["avatar_url"]
    assert avatar_url.startswith("/uploads/avatars/")

    profile = client.get("/users/profile", headers=headers)
    assert profile.json()["avatar_url"] == avatar_url

    # Файл доступен по статическому адресу.
    assert client.get(avatar_url).status_code == 200

    deleted = client.delete("/users/profile/avatar", headers=headers)

    assert deleted.status_code == 200

    profile_after = client.get("/users/profile", headers=headers)
    assert profile_after.json()["avatar_url"] is None
    assert client.get(avatar_url).status_code == 404


def test_avatar_rejects_non_image(client, account):
    response = client.post(
        "/users/profile/avatar",
        files={"file": ("avatar.txt", b"hello", "text/plain")},
        headers=account["headers"],
    )

    assert response.status_code == 400
