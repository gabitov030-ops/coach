# Стартовые данные для новых пользователей.
# Библиотека упражнений и продуктов заполняется один раз при регистрации,
# чтобы приложением можно было пользоваться без ручного ввода основы.

STARTER_EXERCISES = [
    ("Жим штанги лёжа", "chest", "barbell"),
    ("Жим гантелей лёжа", "chest", "dumbbell"),
    ("Отжимания от пола", "chest", "bodyweight"),
    ("Тяга штанги в наклоне", "back", "barbell"),
    ("Тяга верхнего блока", "back", "machine"),
    ("Подтягивания", "back", "bodyweight"),
    ("Жим гантелей сидя", "shoulders", "dumbbell"),
    ("Махи гантелями в стороны", "shoulders", "dumbbell"),
    ("Подъём штанги на бицепс", "biceps", "barbell"),
    ("Сгибания рук с гантелями", "biceps", "dumbbell"),
    ("Французский жим", "triceps", "barbell"),
    ("Разгибания на блоке", "triceps", "machine"),
    ("Приседания со штангой", "legs", "barbell"),
    ("Жим ногами", "legs", "machine"),
    ("Становая тяга", "legs", "barbell"),
    ("Выпады с гантелями", "legs", "dumbbell"),
    ("Планка", "other", "bodyweight"),
]

# Значения КБЖУ указаны на 100 граммов продукта.
STARTER_FOODS = [
    ("Овсяные хлопья", 352, 12.3, 6.1, 59.5),
    ("Гречка отварная", 110, 4.2, 1.1, 21.3),
    ("Рис отварной", 116, 2.2, 0.5, 24.9),
    ("Куриная грудка отварная", 137, 29.8, 1.8, 0.5),
    ("Яйцо куриное", 157, 12.7, 11.5, 0.7),
    ("Творог 5%", 121, 17.0, 5.0, 3.0),
    ("Кефир 1%", 40, 3.0, 1.0, 4.0),
    ("Молоко 2,5%", 52, 2.8, 2.5, 4.7),
    ("Банан", 96, 1.5, 0.2, 21.8),
    ("Яблоко", 52, 0.4, 0.2, 13.8),
    ("Хлеб цельнозерновой", 247, 13.0, 3.4, 41.0),
    ("Лосось", 208, 20.0, 13.0, 0.0),
    ("Оливковое масло", 884, 0.0, 100.0, 0.0),
    ("Картофель отварной", 82, 2.0, 0.4, 17.0),
    ("Греческий йогурт", 59, 10.0, 0.4, 3.6),
]


def seed_user_defaults(connection, user_id: int):
    # Если пользователь уже успел создать собственные продукты,
    # библиотеку не трогаем — иначе стартовый набор будет мешать.
    has_foods = connection.execute(
        "SELECT 1 FROM nutrition_foods WHERE user_id = ? LIMIT 1",
        (user_id,),
    ).fetchone()

    if not has_foods:
        connection.executemany(
            """
            INSERT INTO nutrition_foods (
                user_id, name, calories, protein, fat, carbs
            )
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            [
                (user_id, name, calories, protein, fat, carbs)
                for name, calories, protein, fat, carbs in STARTER_FOODS
            ],
        )

    has_exercises = connection.execute(
        "SELECT 1 FROM exercises WHERE user_id = ? LIMIT 1",
        (user_id,),
    ).fetchone()

    if not has_exercises:
        connection.executemany(
            """
            INSERT INTO exercises (name, muscle_group, equipment, user_id)
            VALUES (?, ?, ?, ?)
            """,
            [
                (name, muscle_group, equipment, user_id)
                for name, muscle_group, equipment in STARTER_EXERCISES
            ],
        )
