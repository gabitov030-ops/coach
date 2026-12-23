# Схема дополнительных таблиц.
# Вынесена отдельно, чтобы и инициализация базы, и запросы,
# и удаление аккаунта пользовались одним источником правды.

# Таблица запланированных тренировок.
# Это отдельная таблица: текущие программы и история тренировок не меняются.
def ensure_workout_calendar_table(connection):
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS workout_calendar_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            program_id INTEGER NOT NULL,
            day_id INTEGER NOT NULL,
            scheduled_date TEXT NOT NULL,
            note TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )

    connection.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_workout_calendar_user_date
        ON workout_calendar_events (user_id, scheduled_date)
        """
    )


# Добавляем столбец в уже существующую таблицу, если его ещё нет.
# Нужно для обновления старых баз без пересоздания таблиц.
def ensure_column(connection, table: str, column: str, definition: str):
    columns = {
        row[1] for row in connection.execute(f"PRAGMA table_info({table})")
    }

    if column not in columns:
        connection.execute(
            f"ALTER TABLE {table} ADD COLUMN {column} {definition}"
        )


# Таблицы дневника питания.
# Данные каждого пользователя изолированы по user_id.
def ensure_nutrition_tables(connection):
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS nutrition_foods (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            calories REAL NOT NULL DEFAULT 0,
            protein REAL NOT NULL DEFAULT 0,
            fat REAL NOT NULL DEFAULT 0,
            carbs REAL NOT NULL DEFAULT 0,
            barcode TEXT,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )

    # Штрихкод появился в расширенном питании: добавляем в старые базы.
    ensure_column(connection, "nutrition_foods", "barcode", "TEXT")

    connection.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_nutrition_foods_user_name
        ON nutrition_foods (user_id, name)
        """
    )

    # Один и тот же штрихкод не должен встречаться дважды в библиотеке.
    connection.execute(
        """
        CREATE UNIQUE INDEX IF NOT EXISTS idx_nutrition_foods_user_barcode
        ON nutrition_foods (user_id, barcode)
        WHERE barcode IS NOT NULL
        """
    )

    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS nutrition_targets (
            user_id INTEGER PRIMARY KEY,
            calories REAL NOT NULL DEFAULT 2500,
            protein REAL NOT NULL DEFAULT 150,
            fat REAL NOT NULL DEFAULT 80,
            carbs REAL NOT NULL DEFAULT 295,
            water_goal_ml REAL NOT NULL DEFAULT 2000,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )

    # Цель по воде: по умолчанию 2 литра в день.
    ensure_column(
        connection,
        "nutrition_targets",
        "water_goal_ml",
        "REAL NOT NULL DEFAULT 2000",
    )

    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS nutrition_entries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            food_id INTEGER,
            recipe_id INTEGER,
            entry_date TEXT NOT NULL,
            meal_type TEXT NOT NULL,
            food_name TEXT NOT NULL,
            amount_g REAL NOT NULL,
            calories REAL NOT NULL DEFAULT 0,
            protein REAL NOT NULL DEFAULT 0,
            fat REAL NOT NULL DEFAULT 0,
            carbs REAL NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )

    # Ссылка на рецепт у записи дневника.
    ensure_column(connection, "nutrition_entries", "recipe_id", "INTEGER")

    connection.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_nutrition_entries_user_date
        ON nutrition_entries (user_id, entry_date)
        """
    )

    connection.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_nutrition_entries_user_food
        ON nutrition_entries (user_id, food_id)
        """
    )

    # Рецепты: домашние блюда из продуктов с расчётом КБЖУ.
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS nutrition_recipes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            servings REAL NOT NULL DEFAULT 1,
            cooked_weight_g REAL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )

    connection.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_nutrition_recipes_user
        ON nutrition_recipes (user_id, name)
        """
    )

    # Ингредиенты рецепта хранят снимок КБЖУ на 100 г,
    # чтобы рецепт не менялся и не ломался при удалении продукта.
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS nutrition_recipe_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            recipe_id INTEGER NOT NULL,
            food_id INTEGER,
            name TEXT NOT NULL,
            calories REAL NOT NULL DEFAULT 0,
            protein REAL NOT NULL DEFAULT 0,
            fat REAL NOT NULL DEFAULT 0,
            carbs REAL NOT NULL DEFAULT 0,
            amount_g REAL NOT NULL,
            item_order INTEGER NOT NULL DEFAULT 1,
            FOREIGN KEY (recipe_id)
                REFERENCES nutrition_recipes(id)
                ON DELETE CASCADE
        )
        """
    )

    connection.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_nutrition_recipe_items_recipe
        ON nutrition_recipe_items (recipe_id)
        """
    )

    # Журнал воды: каждая запись — один добавленный объём.
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS nutrition_water_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            entry_date TEXT NOT NULL,
            amount_ml INTEGER NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )

    connection.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_nutrition_water_user_date
        ON nutrition_water_logs (user_id, entry_date)
        """
    )

    # Шаблоны приёмов пищи: сохранённый набор продуктов и блюд.
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS nutrition_meal_templates (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            meal_type TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )

    connection.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_nutrition_meal_templates_user
        ON nutrition_meal_templates (user_id, meal_type)
        """
    )

    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS nutrition_meal_template_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            template_id INTEGER NOT NULL,
            food_id INTEGER,
            recipe_id INTEGER,
            name TEXT NOT NULL,
            calories REAL NOT NULL DEFAULT 0,
            protein REAL NOT NULL DEFAULT 0,
            fat REAL NOT NULL DEFAULT 0,
            carbs REAL NOT NULL DEFAULT 0,
            amount_g REAL NOT NULL,
            item_order INTEGER NOT NULL DEFAULT 1,
            FOREIGN KEY (template_id)
                REFERENCES nutrition_meal_templates(id)
                ON DELETE CASCADE
        )
        """
    )

    connection.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_nutrition_meal_template_items
        ON nutrition_meal_template_items (template_id)
        """
    )


# Таблица замеров тела: вес и обхваты, один замер в день.
def ensure_measurement_tables(connection):
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS body_measurements (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            measured_date TEXT NOT NULL,
            weight REAL,
            chest REAL,
            waist REAL,
            hips REAL,
            neck REAL,
            arm REAL,
            thigh REAL,
            note TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE (user_id, measured_date)
        )
        """
    )

    connection.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_body_measurements_user_date
        ON body_measurements (user_id, measured_date)
        """
    )


# Таблица фото прогресса: приватная галерея пользователя.
# Файлы хранятся в progress_photos рядом с uploads и не раздаются статикой.
def ensure_progress_photo_tables(connection):
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS progress_photos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            taken_date TEXT NOT NULL,
            pose TEXT NOT NULL DEFAULT 'front',
            note TEXT NOT NULL DEFAULT '',
            file_name TEXT NOT NULL,
            mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )

    connection.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_progress_photos_user_date
        ON progress_photos (user_id, taken_date)
        """
    )


# Push-уведомления: устройства, настройки напоминаний и журнал отправок.
# Журнал не даёт отправить одно и то же напоминание дважды за день.
def ensure_push_notification_tables(connection):
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS push_devices (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            token TEXT NOT NULL UNIQUE,
            platform TEXT NOT NULL DEFAULT 'android',
            device_name TEXT NOT NULL DEFAULT '',
            app_version TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )
        """
    )

    connection.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_push_devices_user
        ON push_devices (user_id)
        """
    )

    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS push_preferences (
            user_id INTEGER PRIMARY KEY,
            workouts_enabled INTEGER NOT NULL DEFAULT 0,
            water_enabled INTEGER NOT NULL DEFAULT 0,
            meals_enabled INTEGER NOT NULL DEFAULT 0,
            workout_reminder_hour INTEGER NOT NULL DEFAULT 9,
            water_start_hour INTEGER NOT NULL DEFAULT 10,
            water_end_hour INTEGER NOT NULL DEFAULT 20,
            water_interval_hours INTEGER NOT NULL DEFAULT 2,
            breakfast_hour INTEGER NOT NULL DEFAULT 9,
            lunch_hour INTEGER NOT NULL DEFAULT 13,
            dinner_hour INTEGER NOT NULL DEFAULT 19,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )
        """
    )

    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS push_notification_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            kind TEXT NOT NULL,
            slot TEXT NOT NULL,
            local_date TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE (user_id, kind, slot, local_date)
        )
        """
    )

    connection.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_push_log_date
        ON push_notification_log (local_date)
        """
    )


# Создаём все дополнительные таблицы разом.
def ensure_optional_tables(connection):
    ensure_workout_calendar_table(connection)
    ensure_nutrition_tables(connection)
    ensure_measurement_tables(connection)
    ensure_progress_photo_tables(connection)
    ensure_push_notification_tables(connection)
