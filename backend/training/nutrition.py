# Общие помощники расширенного питания:
# штрихкоды, расчёт рецептов и порций. Используются и в дневнике,
# и в дополнительных маршрутах (рецепты, вода, приёмы пищи).

from fastapi import HTTPException

# Поля пищевой ценности в едином порядке.
NUTRIENT_FIELDS = ("calories", "protein", "fat", "carbs")

# Допустимые значения приёма пищи.
NUTRITION_MEALS = ("breakfast", "lunch", "dinner", "snack")


# Приводим штрихкод к цифрам и проверяем длину (EAN-8, UPC, EAN-13 и т.п.).
def normalize_barcode(value):
    if value is None:
        return None

    cleaned = str(value).strip().replace(" ", "").replace("-", "")

    if not cleaned:
        return None

    if not cleaned.isdigit() or not (8 <= len(cleaned) <= 14):
        raise HTTPException(
            status_code=422,
            detail="Штрихкод должен содержать от 8 до 14 цифр",
        )

    return cleaned


# Округляем КБЖУ до двух знаков после запятой.
def round_nutrients(values) -> dict:
    return {
        field: round(float(values.get(field, 0) or 0), 2)
        for field in NUTRIENT_FIELDS
    }


# Считаем КБЖУ порции по значениям на 100 граммов.
def calculate_portion(per_100g, amount_g: float) -> dict:
    multiplier = float(amount_g) / 100

    return round_nutrients(
        {
            field: float(per_100g.get(field, 0) or 0) * multiplier
            for field in NUTRIENT_FIELDS
        }
    )


# Собираем ответ по рецепту: итог, на 100 г и на порцию.
def serialize_recipe(recipe, items) -> dict:
    item_list = []
    totals = {field: 0.0 for field in NUTRIENT_FIELDS}
    total_weight = 0.0

    for item in items:
        per_100g = {
            field: float(item[field] or 0) for field in NUTRIENT_FIELDS
        }
        amount_g = float(item["amount_g"])
        total_weight += amount_g

        for field in NUTRIENT_FIELDS:
            totals[field] += per_100g[field] * amount_g / 100

        item_list.append(
            {
                "id": item["id"],
                "food_id": item["food_id"],
                "name": item["name"],
                "amount_g": amount_g,
                "calories": round(per_100g["calories"], 2),
                "protein": round(per_100g["protein"], 2),
                "fat": round(per_100g["fat"], 2),
                "carbs": round(per_100g["carbs"], 2),
            }
        )

    totals = round_nutrients(totals)
    servings = float(recipe["servings"] or 1)
    cooked_weight_g = recipe["cooked_weight_g"]

    # Для расчёта на 100 г берём вес готового блюда, если он указан,
    # иначе сумму веса ингредиентов.
    basis_weight = (
        float(cooked_weight_g) if cooked_weight_g else total_weight
    )
    per_100g = round_nutrients(
        {
            field: (totals[field] / basis_weight * 100)
            if basis_weight > 0
            else 0
            for field in NUTRIENT_FIELDS
        }
    )
    per_serving = round_nutrients(
        {
            field: (totals[field] / servings) if servings > 0 else 0
            for field in NUTRIENT_FIELDS
        }
    )

    return {
        "id": recipe["id"],
        "name": recipe["name"],
        "servings": servings,
        "cooked_weight_g": (
            float(cooked_weight_g) if cooked_weight_g is not None else None
        ),
        "total_weight_g": round(total_weight, 1),
        "totals": totals,
        "per_100g": per_100g,
        "per_serving": per_serving,
        "items": item_list,
        "created_at": recipe["created_at"],
        "updated_at": recipe["updated_at"],
    }


# Загружаем рецепт пользователя и считаем его КБЖУ.
def load_recipe(connection, recipe_id: int, user_id: int) -> dict:
    recipe = connection.execute(
        """
        SELECT
            id, name, servings, cooked_weight_g, created_at, updated_at
        FROM nutrition_recipes
        WHERE id = ? AND user_id = ?
        """,
        (recipe_id, user_id),
    ).fetchone()

    if recipe is None:
        raise HTTPException(status_code=404, detail="Рецепт не найден")

    items = connection.execute(
        """
        SELECT id, food_id, name, calories, protein, fat, carbs, amount_g
        FROM nutrition_recipe_items
        WHERE recipe_id = ?
        ORDER BY item_order, id
        """,
        (recipe_id,),
    ).fetchall()

    return serialize_recipe(recipe, items)
