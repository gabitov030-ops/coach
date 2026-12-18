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
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )

    connection.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_nutrition_foods_user_name
        ON nutrition_foods (user_id, name)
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
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )

    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS nutrition_entries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            food_id INTEGER,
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


# Создаём все дополнительные таблицы разом.
def ensure_optional_tables(connection):
    ensure_workout_calendar_table(connection)
    ensure_nutrition_tables(connection)
    ensure_measurement_tables(connection)
    ensure_progress_photo_tables(connection)
