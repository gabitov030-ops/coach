# Проверки служебных маршрутов.


def test_health_reports_ok(client):
    response = client.get("/health")

    assert response.status_code == 200

    body = response.json()

    assert body["status"] == "ok"
    assert body["database"] == "ok"
    assert body["version"] == "0.1.0"


def test_root_is_online(client):
    response = client.get("/")

    assert response.status_code == 200
    assert response.json()["status"] == "online"


def test_protected_route_requires_token(client):
    response = client.get("/training/programs")

    assert response.status_code in (401, 403)
