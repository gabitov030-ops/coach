# Расширенное питание Coach: вода, рецепты и шаблоны приёмов пищи.
#
# Маршруты продолжают раздел /training/nutrition, используют те же таблицы
# и авторизацию. Данные изолированы по user_id.

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from history.sessions import (
    get_or_create_nutrition_targets,
    get_user_nutrition_food,
    validate_nutrition_date,
)
from training.auth import get_current_user
from training.database import get_connection
from training.nutrition import (
    NUTRIENT_FIELDS,
    NUTRITION_MEALS,
    calculate_portion,
    load_recipe,
    round_nutrients,
    serialize_recipe,
)
from training.schema import ensure_nutrition_tables

router = APIRouter()


# ============================================
# ВОДА
# ============================================


class WaterLogCreate(BaseModel):
    entry_date: str
    amount_ml: int


# Собираем сводку по воде за день: выпито, цель и журнал добавлений.
def get_water_summary(connection, user_id: int, entry_date: str) -> dict:
    targets = get_or_create_nutrition_targets(connection, user_id)

    rows = connection.execute(
        """
        SELECT id, amount_ml, created_at
        FROM nutrition_water_logs
        WHERE user_id = ? AND entry_date = ?
        ORDER BY id
        """,
        (user_id, entry_date),
    ).fetchall()

    entries = [dict(row) for row in rows]
    total_ml = sum(int(entry["amount_ml"]) for entry in entries)
    goal_ml = int(round(float(targets.get("water_goal_ml") or 2000)))

    return {
        "date": entry_date,
        "total_ml": total_ml,
        "goal_ml": goal_ml,
        "entries": entries,
    }


# Получаем дневник воды за выбранную дату.
@router.get("/nutrition/water")
def get_nutrition_water(
    date: str = Query(..., description="Дата: YYYY-MM-DD"),
    current_user: dict = Depends(get_current_user),
):
    validate_nutrition_date(date)

    with get_connection() as connection:
        ensure_nutrition_tables(connection)
        return get_water_summary(connection, current_user["id"], date)


# Добавляем выпитую воду за день.
@router.post("/nutrition/water")
def add_nutrition_water(
    log: WaterLogCreate,
    current_user: dict = Depends(get_current_user),
):
    validate_nutrition_date(log.entry_date)

    if log.amount_ml < 1 or log.amount_ml > 5000:
        raise HTTPException(
            status_code=422,
            detail="Объём воды должен быть от 1 до 5000 мл",
        )

    user_id = current_user["id"]

    with get_connection() as connection:
        ensure_nutrition_tables(connection)
        connection.execute(
            """
            INSERT INTO nutrition_water_logs (user_id, entry_date, amount_ml)
            VALUES (?, ?, ?)
            """,
            (user_id, log.entry_date, log.amount_ml),
        )
        return get_water_summary(connection, user_id, log.entry_date)


# Отменяем последнее добавление воды (или любое по id).
@router.delete("/nutrition/water/{log_id}")
def delete_nutrition_water(
    log_id: int,
    current_user: dict = Depends(get_current_user),
):
    user_id = current_user["id"]

    with get_connection() as connection:
        ensure_nutrition_tables(connection)
        row = connection.execute(
            """
            SELECT id, entry_date
            FROM nutrition_water_logs
            WHERE id = ? AND user_id = ?
            """,
            (log_id, user_id),
        ).fetchone()

        if row is None:
            raise HTTPException(
                status_code=404,
                detail="Запись воды не найдена",
            )

        connection.execute(
            "DELETE FROM nutrition_water_logs WHERE id = ? AND user_id = ?",
            (log_id, user_id),
        )
        return get_water_summary(connection, user_id, row["entry_date"])


# ============================================
# РЕЦЕПТЫ
# ============================================


class RecipeItemInput(BaseModel):
    food_id: int
    amount_g: float


class RecipeCreate(BaseModel):
    name: str
    servings: float = 1
    cooked_weight_g: float | None = None
    items: list[RecipeItemInput]


class RecipeUpdate(BaseModel):
    name: str | None = None
    servings: float | None = None
    cooked_weight_g: float | None = None
    items: list[RecipeItemInput] | None = None


def validate_recipe_header(name, servings, cooked_weight_g):
    cleaned_name = (name or "").strip()
    if not cleaned_name or len(cleaned_name) > 120:
        raise HTTPException(
            status_code=422,
            detail="Название рецепта должно содержать от 1 до 120 символов",
        )

    if servings is None or servings <= 0 or servings > 100:
        raise HTTPException(
            status_code=422,
            detail="Количество порций должно быть от 0 до 100",
        )

    if cooked_weight_g is not None and (
        cooked_weight_g < 1 or cooked_weight_g > 10000
    ):
        raise HTTPException(
            status_code=422,
            detail="Вес готового блюда должен быть от 1 до 10000 г",
        )

    return cleaned_name


# Проверяем ингредиенты и сохраняем снимок КБЖУ продуктов на 100 г.
def resolve_recipe_items(connection, user_id: int, raw_items) -> list[dict]:
    if not raw_items:
        raise HTTPException(
            status_code=422,
            detail="Добавь хотя бы один ингредиент",
        )

    if len(raw_items) > 50:
        raise HTTPException(
            status_code=422,
            detail="В рецепте может быть не больше 50 ингредиентов",
        )

    # Одинаковые продукты в списке суммируем, сохраняя порядок.
    amounts: dict[int, float] = {}
    order: list[int] = []

    for raw_item in raw_items:
        amount_g = float(raw_item.amount_g)
        if amount_g <= 0 or amount_g > 10000:
            raise HTTPException(
                status_code=422,
                detail="Вес ингредиента должен быть от 0 до 10000 г",
            )

        if raw_item.food_id not in amounts:
            amounts[raw_item.food_id] = 0.0
            order.append(raw_item.food_id)

        amounts[raw_item.food_id] += amount_g

    resolved = []
    for food_id in order:
        food = get_user_nutrition_food(connection, food_id, user_id)
        resolved.append(
            {
                "food_id": food["id"],
                "name": food["name"],
                "calories": food["calories"],
                "protein": food["protein"],
                "fat": food["fat"],
                "carbs": food["carbs"],
                "amount_g": round(amounts[food_id], 2),
            }
        )

    return resolved


def insert_recipe_items(connection, recipe_id: int, items: list[dict]):
    connection.executemany(
        """
        INSERT INTO nutrition_recipe_items (
            recipe_id, food_id, name, calories, protein, fat, carbs,
            amount_g, item_order
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        [
            (
                recipe_id,
                item["food_id"],
                item["name"],
                item["calories"],
                item["protein"],
                item["fat"],
                item["carbs"],
                item["amount_g"],
                index + 1,
            )
            for index, item in enumerate(items)
        ],
    )


# Список рецептов пользователя с рассчитанным КБЖУ.
@router.get("/nutrition/recipes")
def get_nutrition_recipes(current_user: dict = Depends(get_current_user)):
    user_id = current_user["id"]

    with get_connection() as connection:
        ensure_nutrition_tables(connection)
        recipes = connection.execute(
            """
            SELECT id, name, servings, cooked_weight_g, created_at, updated_at
            FROM nutrition_recipes
            WHERE user_id = ?
            ORDER BY name COLLATE NOCASE, id
            """,
            (user_id,),
        ).fetchall()

        result = []
        for recipe in recipes:
            items = connection.execute(
                """
                SELECT id, food_id, name, calories, protein, fat, carbs, amount_g
                FROM nutrition_recipe_items
                WHERE recipe_id = ?
                ORDER BY item_order, id
                """,
                (recipe["id"],),
            ).fetchall()
            result.append(serialize_recipe(recipe, items))

    return result


# Создаём рецепт из продуктов библиотеки.
@router.post("/nutrition/recipes")
def create_nutrition_recipe(
    recipe: RecipeCreate,
    current_user: dict = Depends(get_current_user),
):
    user_id = current_user["id"]
    name = validate_recipe_header(
        recipe.name, recipe.servings, recipe.cooked_weight_g
    )

    with get_connection() as connection:
        ensure_nutrition_tables(connection)
        items = resolve_recipe_items(connection, user_id, recipe.items)

        cursor = connection.execute(
            """
            INSERT INTO nutrition_recipes (
                user_id, name, servings, cooked_weight_g
            )
            VALUES (?, ?, ?, ?)
            """,
            (user_id, name, recipe.servings, recipe.cooked_weight_g),
        )
        recipe_id = cursor.lastrowid
        insert_recipe_items(connection, recipe_id, items)
        return load_recipe(connection, recipe_id, user_id)


# Обновляем рецепт: состав можно заменить целиком.
@router.patch("/nutrition/recipes/{recipe_id}")
def update_nutrition_recipe(
    recipe_id: int,
    recipe: RecipeUpdate,
    current_user: dict = Depends(get_current_user),
):
    update_data = recipe.model_dump(exclude_unset=True)
    if not update_data:
        raise HTTPException(status_code=400, detail="No fields to update")

    user_id = current_user["id"]

    with get_connection() as connection:
        ensure_nutrition_tables(connection)
        existing = connection.execute(
            """
            SELECT id, name, servings, cooked_weight_g
            FROM nutrition_recipes
            WHERE id = ? AND user_id = ?
            """,
            (recipe_id, user_id),
        ).fetchone()

        if existing is None:
            raise HTTPException(status_code=404, detail="Рецепт не найден")

        name = validate_recipe_header(
            update_data.get("name", existing["name"]),
            update_data.get("servings", existing["servings"]),
            (
                update_data["cooked_weight_g"]
                if "cooked_weight_g" in update_data
                else existing["cooked_weight_g"]
            ),
        )

        new_items = None
        if "items" in update_data:
            if update_data["items"] is None:
                raise HTTPException(
                    status_code=422,
                    detail="Добавь хотя бы один ингредиент",
                )
            new_items = resolve_recipe_items(
                connection, user_id, recipe.items or []
            )

        cooked_weight_g = (
            update_data["cooked_weight_g"]
            if "cooked_weight_g" in update_data
            else existing["cooked_weight_g"]
        )
        servings = update_data.get("servings", existing["servings"])

        connection.execute(
            """
            UPDATE nutrition_recipes
            SET name = ?, servings = ?, cooked_weight_g = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND user_id = ?
            """,
            (name, servings, cooked_weight_g, recipe_id, user_id),
        )

        if new_items is not None:
            connection.execute(
                "DELETE FROM nutrition_recipe_items WHERE recipe_id = ?",
                (recipe_id,),
            )
            insert_recipe_items(connection, recipe_id, new_items)

        return load_recipe(connection, recipe_id, user_id)


# Удаляем рецепт. Записи дневника остаются в истории со снимком КБЖУ.
@router.delete("/nutrition/recipes/{recipe_id}")
def delete_nutrition_recipe(
    recipe_id: int,
    current_user: dict = Depends(get_current_user),
):
    user_id = current_user["id"]

    with get_connection() as connection:
        ensure_nutrition_tables(connection)
        existing = connection.execute(
            "SELECT id FROM nutrition_recipes WHERE id = ? AND user_id = ?",
            (recipe_id, user_id),
        ).fetchone()

        if existing is None:
            raise HTTPException(status_code=404, detail="Рецепт не найден")

        connection.execute(
            """
            UPDATE nutrition_entries SET recipe_id = NULL
            WHERE recipe_id = ? AND user_id = ?
            """,
            (recipe_id, user_id),
        )
        connection.execute(
            """
            UPDATE nutrition_meal_template_items SET recipe_id = NULL
            WHERE recipe_id = ?
              AND template_id IN (
                  SELECT id FROM nutrition_meal_templates WHERE user_id = ?
              )
            """,
            (recipe_id, user_id),
        )
        connection.execute(
            "DELETE FROM nutrition_recipe_items WHERE recipe_id = ?",
            (recipe_id,),
        )
        connection.execute(
            "DELETE FROM nutrition_recipes WHERE id = ? AND user_id = ?",
            (recipe_id, user_id),
        )

    return {"message": "Рецепт удалён", "id": recipe_id}


# ============================================
# ШАБЛОНЫ ПРИЁМОВ ПИЩИ
# ============================================


class MealTemplateFromMeal(BaseModel):
    name: str
    entry_date: str
    meal_type: str


class MealTemplateApply(BaseModel):
    entry_date: str
    meal_type: str | None = None


# Превращаем шаблон и его позиции в ответ API с итоговым КБЖУ.
def serialize_meal_template(template, items) -> dict:
    item_list = []
    totals = {field: 0.0 for field in NUTRIENT_FIELDS}

    for item in items:
        per_100g = {
            field: float(item[field] or 0) for field in NUTRIENT_FIELDS
        }
        amount_g = float(item["amount_g"])

        for field in NUTRIENT_FIELDS:
            totals[field] += per_100g[field] * amount_g / 100

        item_list.append(
            {
                "id": item["id"],
                "food_id": item["food_id"],
                "recipe_id": item["recipe_id"],
                "name": item["name"],
                "amount_g": amount_g,
                "calories": round(per_100g["calories"], 2),
                "protein": round(per_100g["protein"], 2),
                "fat": round(per_100g["fat"], 2),
                "carbs": round(per_100g["carbs"], 2),
            }
        )

    return {
        "id": template["id"],
        "name": template["name"],
        "meal_type": template["meal_type"],
        "items": item_list,
        "totals": round_nutrients(totals),
        "created_at": template["created_at"],
        "updated_at": template["updated_at"],
    }


def load_meal_template(connection, template_id: int, user_id: int) -> dict:
    template = connection.execute(
        """
        SELECT id, name, meal_type, created_at, updated_at
        FROM nutrition_meal_templates
        WHERE id = ? AND user_id = ?
        """,
        (template_id, user_id),
    ).fetchone()

    if template is None:
        raise HTTPException(status_code=404, detail="Шаблон приёма пищи не найден")

    items = connection.execute(
        """
        SELECT id, food_id, recipe_id, name, calories, protein, fat, carbs,
               amount_g
        FROM nutrition_meal_template_items
        WHERE template_id = ?
        ORDER BY item_order, id
        """,
        (template_id,),
    ).fetchall()

    return serialize_meal_template(template, items)


# Список сохранённых приёмов пищи.
@router.get("/nutrition/meal-templates")
def get_meal_templates(current_user: dict = Depends(get_current_user)):
    user_id = current_user["id"]

    with get_connection() as connection:
        ensure_nutrition_tables(connection)
        templates = connection.execute(
            """
            SELECT id, name, meal_type, created_at, updated_at
            FROM nutrition_meal_templates
            WHERE user_id = ?
            ORDER BY meal_type, name COLLATE NOCASE, id
            """,
            (user_id,),
        ).fetchall()

        result = []
        for template in templates:
            items = connection.execute(
                """
                SELECT id, food_id, recipe_id, name, calories, protein, fat,
                       carbs, amount_g
                FROM nutrition_meal_template_items
                WHERE template_id = ?
                ORDER BY item_order, id
                """,
                (template["id"],),
            ).fetchall()
            result.append(serialize_meal_template(template, items))

    return result


# Сохраняем текущий приём пищи из дневника как шаблон.
@router.post("/nutrition/meal-templates/from-meal")
def create_meal_template_from_meal(
    payload: MealTemplateFromMeal,
    current_user: dict = Depends(get_current_user),
):
    validate_nutrition_date(payload.entry_date)

    if payload.meal_type not in NUTRITION_MEALS:
        raise HTTPException(status_code=422, detail="Invalid meal_type")

    name = payload.name.strip()
    if not name or len(name) > 80:
        raise HTTPException(
            status_code=422,
            detail="Название приёма пищи должно содержать от 1 до 80 символов",
        )

    user_id = current_user["id"]

    with get_connection() as connection:
        ensure_nutrition_tables(connection)
        entries = connection.execute(
            """
            SELECT id, food_id, recipe_id, food_name, amount_g,
                   calories, protein, fat, carbs
            FROM nutrition_entries
            WHERE user_id = ? AND entry_date = ? AND meal_type = ?
            ORDER BY id
            """,
            (user_id, payload.entry_date, payload.meal_type),
        ).fetchall()

        if not entries:
            raise HTTPException(
                status_code=422,
                detail="В этом приёме пищи пока нет записей",
            )

        if len(entries) > 50:
            raise HTTPException(
                status_code=422,
                detail="В шаблоне может быть не больше 50 позиций",
            )

        cursor = connection.execute(
            """
            INSERT INTO nutrition_meal_templates (user_id, name, meal_type)
            VALUES (?, ?, ?)
            """,
            (user_id, name, payload.meal_type),
        )
        template_id = cursor.lastrowid

        item_rows = []
        for index, entry in enumerate(entries):
            amount_g = float(entry["amount_g"])
            multiplier = 100 / amount_g if amount_g > 0 else 0
            item_rows.append(
                (
                    template_id,
                    entry["food_id"],
                    entry["recipe_id"],
                    entry["food_name"],
                    round(float(entry["calories"]) * multiplier, 2),
                    round(float(entry["protein"]) * multiplier, 2),
                    round(float(entry["fat"]) * multiplier, 2),
                    round(float(entry["carbs"]) * multiplier, 2),
                    amount_g,
                    index + 1,
                )
            )

        connection.executemany(
            """
            INSERT INTO nutrition_meal_template_items (
                template_id, food_id, recipe_id, name, calories, protein, fat,
                carbs, amount_g, item_order
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            item_rows,
        )

        return load_meal_template(connection, template_id, user_id)


# Применяем шаблон: добавляем все позиции в выбранный день и приём пищи.
@router.post("/nutrition/meal-templates/{template_id}/apply")
def apply_meal_template(
    template_id: int,
    payload: MealTemplateApply,
    current_user: dict = Depends(get_current_user),
):
    validate_nutrition_date(payload.entry_date)
    user_id = current_user["id"]

    with get_connection() as connection:
        ensure_nutrition_tables(connection)
        template = connection.execute(
            """
            SELECT id, name, meal_type
            FROM nutrition_meal_templates
            WHERE id = ? AND user_id = ?
            """,
            (template_id, user_id),
        ).fetchone()

        if template is None:
            raise HTTPException(
                status_code=404,
                detail="Шаблон приёма пищи не найден",
            )

        meal_type = payload.meal_type or template["meal_type"]
        if meal_type not in NUTRITION_MEALS:
            raise HTTPException(status_code=422, detail="Invalid meal_type")

        items = connection.execute(
            """
            SELECT id, food_id, recipe_id, name, calories, protein, fat,
                   carbs, amount_g
            FROM nutrition_meal_template_items
            WHERE template_id = ?
            ORDER BY item_order, id
            """,
            (template_id,),
        ).fetchall()

        created = 0
        for item in items:
            food_id = None
            if item["food_id"] is not None:
                food_exists = connection.execute(
                    """
                    SELECT 1 FROM nutrition_foods
                    WHERE id = ? AND user_id = ?
                    """,
                    (item["food_id"], user_id),
                ).fetchone()
                if food_exists is not None:
                    food_id = item["food_id"]

            recipe_id = None
            if item["recipe_id"] is not None:
                recipe_exists = connection.execute(
                    """
                    SELECT 1 FROM nutrition_recipes
                    WHERE id = ? AND user_id = ?
                    """,
                    (item["recipe_id"], user_id),
                ).fetchone()
                if recipe_exists is not None:
                    recipe_id = item["recipe_id"]

            nutrients = calculate_portion(dict(item), item["amount_g"])
            connection.execute(
                """
                INSERT INTO nutrition_entries (
                    user_id, food_id, recipe_id, entry_date, meal_type,
                    food_name, amount_g, calories, protein, fat, carbs
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    food_id,
                    recipe_id,
                    payload.entry_date,
                    meal_type,
                    item["name"],
                    item["amount_g"],
                    nutrients["calories"],
                    nutrients["protein"],
                    nutrients["fat"],
                    nutrients["carbs"],
                ),
            )
            created += 1

    return {
        "message": "Приём пищи добавлен в дневник",
        "template_id": template_id,
        "entry_date": payload.entry_date,
        "meal_type": meal_type,
        "created": created,
    }


# Удаляем шаблон приёма пищи.
@router.delete("/nutrition/meal-templates/{template_id}")
def delete_meal_template(
    template_id: int,
    current_user: dict = Depends(get_current_user),
):
    user_id = current_user["id"]

    with get_connection() as connection:
        ensure_nutrition_tables(connection)
        existing = connection.execute(
            """
            SELECT id FROM nutrition_meal_templates
            WHERE id = ? AND user_id = ?
            """,
            (template_id, user_id),
        ).fetchone()

        if existing is None:
            raise HTTPException(
                status_code=404,
                detail="Шаблон приёма пищи не найден",
            )

        connection.execute(
            "DELETE FROM nutrition_meal_template_items WHERE template_id = ?",
            (template_id,),
        )
        connection.execute(
            "DELETE FROM nutrition_meal_templates WHERE id = ? AND user_id = ?",
            (template_id, user_id),
        )

    return {"message": "Шаблон удалён", "id": template_id}
