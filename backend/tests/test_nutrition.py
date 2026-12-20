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


# ============================================
# ВОДА
# ============================================


def test_water_log_and_goal(client, account):
    headers = account["headers"]

    day = client.get(
        f"/training/nutrition/water?date={DAY}",
        headers=headers,
    )
    assert day.status_code == 200
    assert day.json()["total_ml"] == 0
    assert day.json()["goal_ml"] == 2000

    first = client.post(
        "/training/nutrition/water",
        json={"entry_date": DAY, "amount_ml": 250},
        headers=headers,
    )
    assert first.status_code == 200, first.text
    second = client.post(
        "/training/nutrition/water",
        json={"entry_date": DAY, "amount_ml": 500},
        headers=headers,
    )
    assert second.status_code == 200, second.text
    assert second.json()["total_ml"] == 750
    assert len(second.json()["entries"]) == 2

    # Вода за другой день не попадает в этот день.
    other_day = client.get(
        "/training/nutrition/water?date=2026-12-15",
        headers=headers,
    )
    assert other_day.json()["total_ml"] == 0

    log_id = second.json()["entries"][0]["id"]
    deleted = client.delete(
        f"/training/nutrition/water/{log_id}",
        headers=headers,
    )
    assert deleted.status_code == 200, deleted.text
    assert deleted.json()["total_ml"] == 500

    missing = client.delete(
        "/training/nutrition/water/999999",
        headers=headers,
    )
    assert missing.status_code == 404

    # Меняем цель по воде и проверяем, что она сохраняется.
    targets = client.put(
        "/training/nutrition/targets",
        json={
            "calories": 2400,
            "protein": 160,
            "fat": 75,
            "carbs": 280,
            "water_goal_ml": 3000,
        },
        headers=headers,
    )
    assert targets.status_code == 200, targets.text
    assert targets.json()["water_goal_ml"] == 3000

    # Если цель по воде не передана, прежнее значение не сбрасывается.
    keep = client.put(
        "/training/nutrition/targets",
        json={
            "calories": 2300,
            "protein": 155,
            "fat": 72,
            "carbs": 270,
        },
        headers=headers,
    )
    assert keep.status_code == 200, keep.text
    assert keep.json()["water_goal_ml"] == 3000

    day = client.get(
        f"/training/nutrition/water?date={DAY}",
        headers=headers,
    ).json()
    assert day["goal_ml"] == 3000
    assert day["total_ml"] == 500

    for payload in (
        {"entry_date": DAY, "amount_ml": 0},
        {"entry_date": DAY, "amount_ml": 5001},
        {"entry_date": "14.12.2026", "amount_ml": 200},
    ):
        bad = client.post(
            "/training/nutrition/water",
            json=payload,
            headers=headers,
        )
        assert bad.status_code == 422

    bad_goal = client.put(
        "/training/nutrition/targets",
        json={
            "calories": 2300,
            "protein": 155,
            "fat": 72,
            "carbs": 270,
            "water_goal_ml": 50,
        },
        headers=headers,
    )
    assert bad_goal.status_code == 422


# ============================================
# РЕЦЕПТЫ
# ============================================


def create_recipe(client, headers, items, **overrides):
    payload = {
        "name": "Творожная запеканка",
        "servings": 2,
        "cooked_weight_g": 300,
        "items": items,
    }
    payload.update(overrides)

    response = client.post(
        "/training/nutrition/recipes",
        json=payload,
        headers=headers,
    )

    assert response.status_code == 200, response.text
    return response.json()


def test_recipe_calculation_and_entry(client, account):
    headers = account["headers"]

    curd = create_food(client, headers, name="Творог", calories=120, protein=18, fat=5, carbs=3)
    egg = create_food(client, headers, name="Яйцо", calories=150, protein=12, fat=10, carbs=1)

    recipe = create_recipe(
        client,
        headers,
        [
            {"food_id": curd["id"], "amount_g": 200},
            {"food_id": egg["id"], "amount_g": 100},
            {"food_id": curd["id"], "amount_g": 100},
        ],
        name="Запеканка",
        servings=4,
        cooked_weight_g=300,
    )

    # Одинаковые продукты суммируются: творога 300 г + яйцо 100 г.
    assert [item["name"] for item in recipe["items"]] == ["Творог", "Яйцо"]
    assert [item["amount_g"] for item in recipe["items"]] == [300, 100]
    # Итог: 120*3 + 150 = 510 ккал, белок 18*3 + 12 = 66.
    assert recipe["totals"] == {
        "calories": 510,
        "protein": 66,
        "fat": 25,
        "carbs": 10,
    }
    assert recipe["total_weight_g"] == 400
    # На 100 г готового блюда (300 г): 170 ккал, 22 белка.
    assert recipe["per_100g"] == {
        "calories": 170,
        "protein": 22,
        "fat": 8.33,
        "carbs": 3.33,
    }
    # На порцию (4 порции): 127.5 ккал.
    assert recipe["per_serving"] == {
        "calories": 127.5,
        "protein": 16.5,
        "fat": 6.25,
        "carbs": 2.5,
    }

    listed = client.get("/training/nutrition/recipes", headers=headers)
    assert listed.status_code == 200
    assert [item["name"] for item in listed.json()] == ["Запеканка"]

    # Запись дневника по рецепту считается по КБЖУ на 100 г.
    entry = client.post(
        "/training/nutrition/entries",
        json={
            "recipe_id": recipe["id"],
            "amount_g": 200,
            "meal_type": "breakfast",
            "entry_date": DAY,
        },
        headers=headers,
    )
    assert entry.status_code == 200, entry.text
    saved = entry.json()
    assert saved["food_id"] is None
    assert saved["recipe_id"] == recipe["id"]
    assert saved["food_name"] == "Запеканка"
    assert saved["calories"] == 340
    assert saved["protein"] == 44
    assert saved["fat"] == 16.66
    assert saved["carbs"] == 6.66

    # Редактируем рецепт: меняем вес готового блюда и состав.
    updated = client.patch(
        f"/training/nutrition/recipes/{recipe['id']}",
        json={
            "name": "Запеканка новая",
            "cooked_weight_g": None,
            "items": [{"food_id": egg["id"], "amount_g": 200}],
        },
        headers=headers,
    )
    assert updated.status_code == 200, updated.text
    updated_recipe = updated.json()
    assert updated_recipe["name"] == "Запеканка новая"
    assert updated_recipe["cooked_weight_g"] is None
    # Без веса готового блюда база — сумма ингредиентов (200 г).
    assert updated_recipe["per_100g"]["calories"] == 150
    assert updated_recipe["totals"]["calories"] == 300

    # Пересчитываем существующую запись дневника по новому рецепту.
    recalculated = client.patch(
        f"/training/nutrition/entries/{saved['id']}",
        json={"recipe_id": recipe["id"], "amount_g": 100},
        headers=headers,
    )
    assert recalculated.status_code == 200, recalculated.text
    assert recalculated.json()["calories"] == 150
    assert recalculated.json()["food_name"] == "Запеканка новая"

    # Меняем рецепт на продукт.
    switched = client.patch(
        f"/training/nutrition/entries/{saved['id']}",
        json={"food_id": curd["id"], "amount_g": 100},
        headers=headers,
    )
    assert switched.status_code == 200, switched.text
    assert switched.json()["recipe_id"] is None
    assert switched.json()["food_id"] == curd["id"]
    assert switched.json()["calories"] == 120


def test_recipe_survives_food_deletion_and_recipe_deletion(client, account):
    headers = account["headers"]
    food = create_food(client, headers, name="Основа", calories=200, protein=10, fat=8, carbs=20)
    recipe = create_recipe(
        client,
        headers,
        [{"food_id": food["id"], "amount_g": 250}],
        name="Основа-блюдо",
        servings=1,
        cooked_weight_g=None,
    )
    assert recipe["totals"]["calories"] == 500

    # Удаление продукта не меняет рецепт: остаётся снимок КБЖУ.
    assert client.delete(
        f"/training/nutrition/foods/{food['id']}",
        headers=headers,
    ).status_code == 200

    recipes = client.get("/training/nutrition/recipes", headers=headers).json()
    assert len(recipes) == 1
    assert recipes[0]["items"][0]["food_id"] is None
    assert recipes[0]["items"][0]["name"] == "Основа"
    assert recipes[0]["totals"]["calories"] == 500

    entry = client.post(
        "/training/nutrition/entries",
        json={
            "recipe_id": recipe["id"],
            "amount_g": 100,
            "meal_type": "lunch",
            "entry_date": DAY,
        },
        headers=headers,
    )
    assert entry.status_code == 200, entry.text
    assert entry.json()["calories"] == 200

    # Удаляем рецепт: запись дневника остаётся со снимком КБЖУ.
    deleted = client.delete(
        f"/training/nutrition/recipes/{recipe['id']}",
        headers=headers,
    )
    assert deleted.status_code == 200, deleted.text
    assert client.get("/training/nutrition/recipes", headers=headers).json() == []

    day = client.get(
        f"/training/nutrition/day?date={DAY}",
        headers=headers,
    ).json()
    assert len(day["entries"]) == 1
    assert day["entries"][0]["recipe_id"] is None
    assert day["entries"][0]["food_name"] == "Основа-блюдо"
    assert day["entries"][0]["calories"] == 200

    # Запись без рецепта и продукта всё ещё редактируется по снимку.
    resized = client.patch(
        f"/training/nutrition/entries/{day['entries'][0]['id']}",
        json={"amount_g": 250},
        headers=headers,
    )
    assert resized.status_code == 200, resized.text
    assert resized.json()["calories"] == 500
    assert resized.json()["recipe_id"] is None


def test_recipe_validation_and_isolation(client, account):
    headers = account["headers"]
    food = create_food(client, headers)

    no_items = client.post(
        "/training/nutrition/recipes",
        json={"name": "Пусто", "servings": 1, "items": []},
        headers=headers,
    )
    assert no_items.status_code == 422

    zero_amount = client.post(
        "/training/nutrition/recipes",
        json={
            "name": "Ноль",
            "servings": 1,
            "items": [{"food_id": food["id"], "amount_g": 0}],
        },
        headers=headers,
    )
    assert zero_amount.status_code == 422

    bad_servings = client.post(
        "/training/nutrition/recipes",
        json={
            "name": "Порции",
            "servings": 0,
            "items": [{"food_id": food["id"], "amount_g": 100}],
        },
        headers=headers,
    )
    assert bad_servings.status_code == 422

    bad_weight = client.post(
        "/training/nutrition/recipes",
        json={
            "name": "Вес",
            "servings": 1,
            "cooked_weight_g": 0,
            "items": [{"food_id": food["id"], "amount_g": 100}],
        },
        headers=headers,
    )
    assert bad_weight.status_code == 422

    empty_name = client.post(
        "/training/nutrition/recipes",
        json={
            "name": "   ",
            "servings": 1,
            "items": [{"food_id": food["id"], "amount_g": 100}],
        },
        headers=headers,
    )
    assert empty_name.status_code == 422

    missing_food = client.post(
        "/training/nutrition/recipes",
        json={
            "name": "Чужой продукт",
            "servings": 1,
            "items": [{"food_id": 999999, "amount_g": 100}],
        },
        headers=headers,
    )
    assert missing_food.status_code == 404

    # Чужой рецепт не виден и не редактируется.
    recipe = create_recipe(
        client,
        headers,
        [{"food_id": food["id"], "amount_g": 100}],
        name="Мой рецепт",
    )
    assert client.patch(
        "/training/nutrition/recipes/999999",
        json={"name": "Чужой"},
        headers=headers,
    ).status_code == 404
    assert client.delete(
        "/training/nutrition/recipes/999999",
        headers=headers,
    ).status_code == 404
    assert client.patch(
        f"/training/nutrition/recipes/{recipe['id']}",
        json={},
        headers=headers,
    ).status_code == 400


# ============================================
# ШАБЛОНЫ ПРИЁМОВ ПИЩИ
# ============================================


def test_meal_templates_from_meal_and_apply(client, account):
    headers = account["headers"]
    food = create_food(client, headers, name="Каша", calories=100, protein=3, fat=2, carbs=18)
    create_entry(client, headers, food["id"], amount_g=200, meal_type="breakfast")

    recipe = create_recipe(
        client,
        headers,
        [{"food_id": food["id"], "amount_g": 100}],
        name="Каша с молоком",
        servings=1,
        cooked_weight_g=200,
    )
    create_entry(
        client,
        headers,
        None,
        recipe_id=recipe["id"],
        amount_g=150,
        meal_type="breakfast",
    )

    saved = client.post(
        "/training/nutrition/meal-templates/from-meal",
        json={
            "name": "Мой завтрак",
            "entry_date": DAY,
            "meal_type": "breakfast",
        },
        headers=headers,
    )
    assert saved.status_code == 200, saved.text
    template = saved.json()
    assert template["name"] == "Мой завтрак"
    assert template["meal_type"] == "breakfast"
    assert len(template["items"]) == 2
    assert template["items"][0]["food_id"] == food["id"]
    assert template["items"][0]["amount_g"] == 200
    assert template["items"][1]["recipe_id"] == recipe["id"]
    # 200 г каши (200 ккал, 6 г белка) + 150 г рецепта (75 ккал, 2.25 г белка).
    assert template["totals"]["calories"] == 275
    assert template["totals"]["protein"] == 8.25

    listed = client.get(
        "/training/nutrition/meal-templates",
        headers=headers,
    )
    assert listed.status_code == 200
    assert [item["name"] for item in listed.json()] == ["Мой завтрак"]

    # Применяем шаблон на другой день и в другой приём пищи.
    applied = client.post(
        f"/training/nutrition/meal-templates/{template['id']}/apply",
        json={"entry_date": "2026-12-15", "meal_type": "dinner"},
        headers=headers,
    )
    assert applied.status_code == 200, applied.text
    assert applied.json()["created"] == 2
    assert applied.json()["meal_type"] == "dinner"

    day = client.get(
        "/training/nutrition/day?date=2026-12-15",
        headers=headers,
    ).json()
    assert len(day["entries"]) == 2
    assert all(entry["meal_type"] == "dinner" for entry in day["entries"])
    assert day["totals"]["calories"] == 275
    assert [entry["food_name"] for entry in day["entries"]] == [
        "Каша",
        "Каша с молоком",
    ]
    assert day["entries"][1]["recipe_id"] == recipe["id"]

    # По умолчанию шаблон применяется в свой тип приёма пищи.
    same_meal = client.post(
        f"/training/nutrition/meal-templates/{template['id']}/apply",
        json={"entry_date": "2026-12-16"},
        headers=headers,
    )
    assert same_meal.status_code == 200, same_meal.text
    assert same_meal.json()["meal_type"] == "breakfast"

    # После удаления продукта и рецепта шаблон применяется по снимку КБЖУ.
    assert client.delete(
        f"/training/nutrition/foods/{food['id']}",
        headers=headers,
    ).status_code == 200
    assert client.delete(
        f"/training/nutrition/recipes/{recipe['id']}",
        headers=headers,
    ).status_code == 200

    after_delete = client.post(
        f"/training/nutrition/meal-templates/{template['id']}/apply",
        json={"entry_date": "2026-12-17", "meal_type": "lunch"},
        headers=headers,
    )
    assert after_delete.status_code == 200, after_delete.text
    day_after = client.get(
        "/training/nutrition/day?date=2026-12-17",
        headers=headers,
    ).json()
    assert day_after["totals"]["calories"] == 275
    assert all(entry["food_id"] is None for entry in day_after["entries"])
    assert all(entry["recipe_id"] is None for entry in day_after["entries"])

    template_after = client.get(
        "/training/nutrition/meal-templates",
        headers=headers,
    ).json()
    assert all(item["food_id"] is None for item in template_after[0]["items"])
    assert all(item["recipe_id"] is None for item in template_after[0]["items"])

    deleted = client.delete(
        f"/training/nutrition/meal-templates/{template['id']}",
        headers=headers,
    )
    assert deleted.status_code == 200, deleted.text
    assert client.get(
        "/training/nutrition/meal-templates",
        headers=headers,
    ).json() == []
    assert client.delete(
        f"/training/nutrition/meal-templates/{template['id']}",
        headers=headers,
    ).status_code == 404
    assert client.post(
        f"/training/nutrition/meal-templates/{template['id']}/apply",
        json={"entry_date": DAY},
        headers=headers,
    ).status_code == 404


def test_meal_template_validation(client, account):
    headers = account["headers"]

    # Нельзя сохранить пустой приём пищи.
    empty = client.post(
        "/training/nutrition/meal-templates/from-meal",
        json={"name": "Пусто", "entry_date": DAY, "meal_type": "lunch"},
        headers=headers,
    )
    assert empty.status_code == 422

    food = create_food(client, headers)
    create_entry(client, headers, food["id"], meal_type="lunch")

    bad_name = client.post(
        "/training/nutrition/meal-templates/from-meal",
        json={"name": "  ", "entry_date": DAY, "meal_type": "lunch"},
        headers=headers,
    )
    assert bad_name.status_code == 422

    bad_meal = client.post(
        "/training/nutrition/meal-templates/from-meal",
        json={"name": "Обед", "entry_date": DAY, "meal_type": "brunch"},
        headers=headers,
    )
    assert bad_meal.status_code == 422

    good = client.post(
        "/training/nutrition/meal-templates/from-meal",
        json={"name": "Обед", "entry_date": DAY, "meal_type": "lunch"},
        headers=headers,
    )
    assert good.status_code == 200, good.text
    template_id = good.json()["id"]

    bad_apply = client.post(
        f"/training/nutrition/meal-templates/{template_id}/apply",
        json={"entry_date": "14.12.2026"},
        headers=headers,
    )
    assert bad_apply.status_code == 422

    bad_apply_meal = client.post(
        f"/training/nutrition/meal-templates/{template_id}/apply",
        json={"entry_date": DAY, "meal_type": "brunch"},
        headers=headers,
    )
    assert bad_apply_meal.status_code == 422


# ============================================
# ШТРИХКОДЫ
# ============================================


def test_barcode_create_search_update_and_duplicate(client, account):
    headers = account["headers"]

    created = create_food(
        client,
        headers,
        name = "Каша с штрихкодом",
        barcode = " 4601234567890 ",
    )
    assert created["barcode"] == "4601234567890"

    # Дубликат штрихкода у того же пользователя запрещён.
    duplicate = client.post(
        "/training/nutrition/foods",
        json={
            "name": "Другая каша",
            "calories": 100,
            "protein": 3,
            "fat": 2,
            "carbs": 18,
            "barcode": "4601234567890",
        },
        headers=headers,
    )
    assert duplicate.status_code == 409

    # Некорректные штрихкоды отклоняются.
    for bad_barcode in ("123", "abcdefgh", "1234-5678-90ab", "1" * 15):
        bad = client.post(
            "/training/nutrition/foods",
            json={
                "name": "Плохой код",
                "calories": 100,
                "protein": 3,
                "fat": 2,
                "carbs": 18,
                "barcode": bad_barcode,
            },
            headers=headers,
        )
        assert bad.status_code == 422

    # Поиск по штрихкоду и его части.
    by_code = client.get(
        "/training/nutrition/foods?search=4601234567890",
        headers=headers,
    )
    assert by_code.status_code == 200
    assert [food["name"] for food in by_code.json()] == ["Каша с штрихкодом"]

    by_part = client.get(
        "/training/nutrition/foods?search=0123456",
        headers=headers,
    )
    assert [food["name"] for food in by_part.json()] == ["Каша с штрихкодом"]

    # Обновляем штрихкод и проверяем конфликт при смене на занятый.
    second = create_food(client, headers, name="Второй продукт")
    updated = client.patch(
        f"/training/nutrition/foods/{second['id']}",
        json={"barcode": "2000000000015"},
        headers=headers,
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["barcode"] == "2000000000015"

    conflict = client.patch(
        f"/training/nutrition/foods/{second['id']}",
        json={"barcode": "4601234567890"},
        headers=headers,
    )
    assert conflict.status_code == 409

    # Очищаем штрихкод: null сохраняется и не мешает создать новый продукт с ним.
    cleared = client.patch(
        f"/training/nutrition/foods/{second['id']}",
        json={"barcode": None},
        headers=headers,
    )
    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["barcode"] is None

    reused = create_food(
        client,
        headers,
        name="Третий продукт",
        barcode="2000000000015",
    )
    assert reused["barcode"] == "2000000000015"

    # Один и тот же штрихкод у разных пользователей допустим.
    other = client.post(
        "/auth/register",
        json={
            "nickname": "other",
            "email": "other-barcode@example.com",
            "password": "StrongPass123",
            "confirm_password": "StrongPass123",
        },
    )
    assert other.status_code == 200, other.text
    login = client.post(
        "/auth/login",
        json={"email": "other-barcode@example.com", "password": "StrongPass123"},
    )
    other_headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    foreign = create_food(
        client,
        other_headers,
        name="Их каша",
        barcode="4601234567890",
    )
    assert foreign["barcode"] == "4601234567890"


def test_entry_without_food_or_recipe_is_rejected(client, account):
    headers = account["headers"]

    neither = client.post(
        "/training/nutrition/entries",
        json={
            "amount_g": 100,
            "meal_type": "lunch",
            "entry_date": DAY,
        },
        headers=headers,
    )
    assert neither.status_code == 422

    food = create_food(client, headers)
    recipe = create_recipe(
        client,
        headers,
        [{"food_id": food["id"], "amount_g": 100}],
        name="Блюдо",
    )
    both = client.post(
        "/training/nutrition/entries",
        json={
            "food_id": food["id"],
            "recipe_id": recipe["id"],
            "amount_g": 100,
            "meal_type": "lunch",
            "entry_date": DAY,
        },
        headers=headers,
    )
    assert both.status_code == 422

    missing_recipe = client.post(
        "/training/nutrition/entries",
        json={
            "recipe_id": 999999,
            "amount_g": 100,
            "meal_type": "lunch",
            "entry_date": DAY,
        },
        headers=headers,
    )
    assert missing_recipe.status_code == 404
