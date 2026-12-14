# Дневник питания: продукты, записи, цели и история.

from training.seed import STARTER_FOODS

DAY = "2026-12-14"


def create_food(client, headers, **overrides):
    payload = {
        "name": "Творожный крем",
        "calories": 120,
        "protein": 18,
        "fat": 5,
        "carbs": 3,
    }
    payload.update(overrides)

    response = client.post(
        "/training/nutrition/foods",
        json=payload,
        headers=headers,
    )

    assert response.status_code == 200, response.text

    return response.json()


def create_entry(client, headers, food_id, **overrides):
    payload = {
        "food_id": food_id,
        "amount_g": 150,
        "meal_type": "breakfast",
        "entry_date": DAY,
    }
    payload.update(overrides)

    response = client.post(
        "/training/nutrition/entries",
        json=payload,
        headers=headers,
    )

    assert response.status_code == 200, response.text

    return response.json()


def test_default_targets_and_empty_day(client, account):
    response = client.get(
        f"/training/nutrition/day?date={DAY}",
        headers=account["headers"],
    )

    assert response.status_code == 200

    day = response.json()

    assert day["targets"]["calories"] == 2500
    assert day["totals"]["calories"] == 0
    assert day["entries"] == []


def test_food_and_entry_calculation(client, account):
    headers = account["headers"]

    food = create_food(client, headers)

    entry = create_entry(client, headers, food["id"])

    # 150 г продукта с 120 ккал / 18 белка на 100 г.
    assert entry["calories"] == 180
    assert entry["protein"] == 27
    assert entry["fat"] == 7.5
    assert entry["carbs"] == 4.5

    day = client.get(
        f"/training/nutrition/day?date={DAY}",
        headers=headers,
    ).json()

    assert len(day["entries"]) == 1
    assert day["entries"][0]["meal_type"] == "breakfast"
    assert day["totals"] == {
        "calories": 180,
        "protein": 27,
        "fat": 7.5,
        "carbs": 4.5,
    }


def test_entry_can_be_updated_and_deleted(client, account):
    headers = account["headers"]

    food = create_food(client, headers)
    entry = create_entry(client, headers, food["id"])

    updated = client.patch(
        f"/training/nutrition/entries/{entry['id']}",
        json={"amount_g": 200, "meal_type": "dinner"},
        headers=headers,
    )

    assert updated.status_code == 200
    assert updated.json()["calories"] == 240
    assert updated.json()["meal_type"] == "dinner"

    history = client.get(
        f"/training/nutrition/history?date_from={DAY}&date_to={DAY}",
        headers=headers,
    )

    assert history.status_code == 200
    assert history.json()[0]["calories"] == 240
    assert history.json()[0]["entries_count"] == 1

    deleted = client.delete(
        f"/training/nutrition/entries/{entry['id']}",
        headers=headers,
    )

    assert deleted.status_code == 200

    day = client.get(
        f"/training/nutrition/day?date={DAY}",
        headers=headers,
    ).json()

    assert day["entries"] == []


def test_targets_can_be_changed(client, account):
    headers = account["headers"]

    response = client.put(
        "/training/nutrition/targets",
        json={
            "calories": 2200,
            "protein": 160,
            "fat": 70,
            "carbs": 250,
        },
        headers=headers,
    )

    assert response.status_code == 200
    assert response.json()["calories"] == 2200

    day = client.get(
        f"/training/nutrition/day?date={DAY}",
        headers=headers,
    ).json()

    assert day["targets"]["calories"] == 2200
    assert day["targets"]["protein"] == 160


def test_food_search_and_library(client, account):
    headers = account["headers"]

    create_food(client, headers)

    found = client.get(
        "/training/nutrition/foods?search=крем",
        headers=headers,
    )

    assert found.status_code == 200
    assert [food["name"] for food in found.json()] == ["Творожный крем"]

    # В библиотеке стартовый набор плюс продукт, созданный вручную.
    assert len(
        client.get("/training/nutrition/foods", headers=headers).json()
    ) == len(STARTER_FOODS) + 1


def test_deleting_food_keeps_history_entry(client, account):
    headers = account["headers"]

    food = create_food(client, headers)
    entry = create_entry(client, headers, food["id"])

    deleted = client.delete(
        f"/training/nutrition/foods/{food['id']}",
        headers=headers,
    )

    assert deleted.status_code == 200

    day = client.get(
        f"/training/nutrition/day?date={DAY}",
        headers=headers,
    ).json()

    assert len(day["entries"]) == 1
    assert day["entries"][0]["id"] == entry["id"]
    assert day["entries"][0]["food_id"] is None
    assert day["entries"][0]["calories"] == 180


def test_nutrition_validation(client, account):
    headers = account["headers"]

    bad_date = client.get(
        "/training/nutrition/day?date=14.12.2026",
        headers=headers,
    )
    bad_meal = client.post(
        "/training/nutrition/entries",
        json={
            "food_id": 1,
            "amount_g": 100,
            "meal_type": "brunch",
            "entry_date": DAY,
        },
        headers=headers,
    )
    missing_food = client.post(
        "/training/nutrition/entries",
        json={
            "food_id": 999999,
            "amount_g": 100,
            "meal_type": "lunch",
            "entry_date": DAY,
        },
        headers=headers,
    )

    assert bad_date.status_code == 422
    assert bad_meal.status_code == 422
    assert missing_food.status_code == 404
