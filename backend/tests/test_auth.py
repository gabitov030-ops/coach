# Регистрация, вход, токены, пароль и удаление аккаунта.

from training.seed import STARTER_EXERCISES, STARTER_FOODS


def register(client, *, nickname="new_user", email="new.user@example.com"):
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

    return response, password


def login(client, email, password):
    return client.post(
        "/auth/login",
        json={"email": email, "password": password},
    )


def test_register_creates_user(client):
    response, _ = register(client)

    assert response.status_code == 200

    body = response.json()

    assert body["user"]["email"] == "new.user@example.com"
    assert body["user"]["nickname"] == "new_user"
    assert body["user"]["id"] > 0


def test_register_rejects_duplicates(client):
    register(client)

    same_email, _ = register(
        client,
        nickname="another_user",
        email="NEW.USER@example.com",
    )
    same_nickname, _ = register(
        client,
        nickname="new_user",
        email="another@example.com",
    )

    assert same_email.status_code == 409
    assert same_nickname.status_code == 409


def test_register_validates_password_confirmation(client):
    response = client.post(
        "/auth/register",
        json={
            "nickname": "new_user",
            "email": "new.user@example.com",
            "password": "StrongPass123",
            "confirm_password": "AnotherPass123",
        },
    )

    assert response.status_code == 422


def test_login_rejects_wrong_credentials(client):
    register(client)

    wrong_password = login(client, "new.user@example.com", "WrongPass123")
    unknown_email = login(client, "unknown@example.com", "StrongPass123")

    assert wrong_password.status_code == 401
    assert unknown_email.status_code == 401


def test_me_returns_current_user(client, account):
    response = client.get("/auth/me", headers=account["headers"])

    assert response.status_code == 200
    assert response.json()["user"]["email"] == account["email"]


def test_invalid_token_is_rejected(client):
    response = client.get(
        "/auth/me",
        headers={"Authorization": "Bearer broken-token"},
    )

    assert response.status_code == 401


def test_new_user_gets_starter_library(client, account):
    foods = client.get(
        "/training/nutrition/foods",
        headers=account["headers"],
    )
    exercises = client.get(
        "/training/exercises",
        headers=account["headers"],
    )

    assert foods.status_code == 200
    assert len(foods.json()) == len(STARTER_FOODS)

    assert exercises.status_code == 200
    assert len(exercises.json()) == len(STARTER_EXERCISES)


def test_password_can_be_changed(client, account):
    new_password = "EvenStronger456"

    response = client.patch(
        "/auth/password",
        json={
            "current_password": account["password"],
            "new_password": new_password,
            "confirm_password": new_password,
        },
        headers=account["headers"],
    )

    assert response.status_code == 200

    assert login(client, account["email"], new_password).status_code == 200
    assert login(client, account["email"], account["password"]).status_code == 401


def test_password_change_validates_current_password(client, account):
    response = client.patch(
        "/auth/password",
        json={
            "current_password": "WrongPass123",
            "new_password": "EvenStronger456",
            "confirm_password": "EvenStronger456",
        },
        headers=account["headers"],
    )

    assert response.status_code == 400


def test_account_can_be_deleted(client, account):
    wrong_password = client.post(
        "/auth/account/delete",
        json={"password": "WrongPass123"},
        headers=account["headers"],
    )

    assert wrong_password.status_code == 400

    response = client.post(
        "/auth/account/delete",
        json={"password": account["password"]},
        headers=account["headers"],
    )

    assert response.status_code == 200

    assert login(client, account["email"], account["password"]).status_code == 401
    assert client.get("/auth/me", headers=account["headers"]).status_code == 401
