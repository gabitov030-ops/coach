
import sqlite3

from training.config import DATABASE_PATH
from training.schema import ensure_optional_tables


# Создаём подключение к базе данных.
def get_connection():
    connection = sqlite3.connect(DATABASE_PATH, timeout=30)

    # Включаем поддержку внешних ключей.
    connection.execute("PRAGMA foreign_keys = ON")

    # Ждём освобождения блокировки, а не падаем сразу с ошибкой.
    connection.execute("PRAGMA busy_timeout = 5000")

    # Позволяем обращаться к столбцам по названиям.
    connection.row_factory = sqlite3.Row

    return connection


def init_db():
    with get_connection() as connection:

        # Создаём таблицу пользователей.
        connection.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                nickname TEXT NOT NULL UNIQUE,
                email TEXT NOT NULL UNIQUE,
                hashed_password TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        # Создаём таблицу упражнений.
        connection.execute("""
            CREATE TABLE IF NOT EXISTS exercises (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                muscle_group TEXT NOT NULL,
                equipment TEXT NOT NULL
            )
        """)

        # Проверяем существующие столбцы таблицы упражнений.
        columns = connection.execute(
            "PRAGMA table_info(exercises)"
        ).fetchall()

        column_names = [column["name"] for column in columns]

        # Добавляем user_id, если его ещё нет.
        if "user_id" not in column_names:
            connection.execute("""
                ALTER TABLE exercises
                ADD COLUMN user_id INTEGER REFERENCES users(id)
            """)

        # Создаём таблицу профилей.
        connection.execute("""
            CREATE TABLE IF NOT EXISTS profiles (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL UNIQUE,
                age INTEGER,
                height REAL,
                weight REAL,
                sex TEXT,
                goal TEXT,
                custom_goal TEXT,
                timezone TEXT DEFAULT 'Europe/Moscow',
                avatar_url TEXT,
                weekly_workout_goal INTEGER NOT NULL DEFAULT 3,
                FOREIGN KEY (user_id) REFERENCES users(id)
            )
        """)

        # Проверяем столбцы существующей таблицы профилей.
        profile_columns = connection.execute(
            "PRAGMA table_info(profiles)"
        ).fetchall()

        profile_column_names = [
            column["name"] for column in profile_columns
        ]

        # Добавляем custom_goal в старую базу, если его ещё нет.
        if "custom_goal" not in profile_column_names:
            connection.execute("""
                ALTER TABLE profiles
                ADD COLUMN custom_goal TEXT
            """)

        # Добавляем avatar_url в старую базу, если его ещё нет.
        if "avatar_url" not in profile_column_names:
            connection.execute("""
                ALTER TABLE profiles
                ADD COLUMN avatar_url TEXT
            """)

        # Добавляем недельную цель по тренировкам (по умолчанию 3 в неделю).
        if "weekly_workout_goal" not in profile_column_names:
            connection.execute("""
                ALTER TABLE profiles
                ADD COLUMN weekly_workout_goal INTEGER NOT NULL DEFAULT 3
            """)

        # Создаём таблицу тренировочных программ.
        connection.execute("""
            CREATE TABLE IF NOT EXISTS workout_programs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                description TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id)
            )
        """)

        # Создаём таблицу тренировочных дней каждой программы.
        connection.execute("""
            CREATE TABLE IF NOT EXISTS workout_days (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                program_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                day_order INTEGER NOT NULL DEFAULT 1,
                FOREIGN KEY (program_id)
                    REFERENCES workout_programs(id)
                    ON DELETE CASCADE
            )
        """)

        # Создаём таблицу упражнений внутри тренировочных дней.
        connection.execute("""
            CREATE TABLE IF NOT EXISTS workout_exercises (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                day_id INTEGER NOT NULL,
                exercise_id INTEGER,
                name TEXT NOT NULL,
                sets INTEGER NOT NULL DEFAULT 3,
                reps TEXT NOT NULL DEFAULT '8-12',
                weight REAL,
                rest_seconds INTEGER DEFAULT 120,
                exercise_order INTEGER NOT NULL DEFAULT 1,
                FOREIGN KEY (day_id)
                    REFERENCES workout_days(id)
                    ON DELETE CASCADE,
                FOREIGN KEY (exercise_id)
                    REFERENCES exercises(id)
            )
        """)

                # Добавляем мышечную группу к упражнениям программы.
        exercise_columns = connection.execute(
            "PRAGMA table_info(workout_exercises)"
        ).fetchall()

        exercise_column_names = [
            column["name"] for column in exercise_columns
        ]

        if "muscle_group" not in exercise_column_names:
            connection.execute("""
                ALTER TABLE workout_exercises
                ADD COLUMN muscle_group TEXT NOT NULL DEFAULT 'other'
            """)

        # Создаём таблицу тренировочных сессий.
        connection.execute("""
            CREATE TABLE IF NOT EXISTS workout_sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                program_id INTEGER NOT NULL,
                day_id INTEGER NOT NULL,
                started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                finished_at TIMESTAMP,
                status TEXT NOT NULL DEFAULT 'active',

                FOREIGN KEY (user_id)
                    REFERENCES users(id),

                FOREIGN KEY (program_id)
                    REFERENCES workout_programs(id),

                FOREIGN KEY (day_id)
                    REFERENCES workout_days(id)
            )
        """)

        # Создаём таблицу упражнений внутри конкретной тренировки.
        connection.execute("""
            CREATE TABLE IF NOT EXISTS workout_session_exercises (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id INTEGER NOT NULL,
                workout_exercise_id INTEGER,
                name TEXT NOT NULL,
                exercise_order INTEGER NOT NULL DEFAULT 1,
                planned_sets INTEGER NOT NULL DEFAULT 3,
                planned_reps TEXT NOT NULL DEFAULT '8-12',
                planned_weight REAL,
                rest_seconds INTEGER DEFAULT 120,

                FOREIGN KEY (session_id)
                    REFERENCES workout_sessions(id)
                    ON DELETE CASCADE,

                FOREIGN KEY (workout_exercise_id)
                    REFERENCES workout_exercises(id)
            )
        """)

                # Добавляем мышечную группу в историю тренировок.
        session_exercise_columns = connection.execute(
            "PRAGMA table_info(workout_session_exercises)"
        ).fetchall()

        session_exercise_column_names = [
            column["name"] for column in session_exercise_columns
        ]

        if "muscle_group" not in session_exercise_column_names:
            connection.execute("""
                ALTER TABLE workout_session_exercises
                ADD COLUMN muscle_group TEXT NOT NULL DEFAULT 'other'
            """)

            # Для старой истории переносим группу из упражнения программы,
            # если исходное упражнение ещё существует.
            connection.execute("""
                UPDATE workout_session_exercises
                SET muscle_group = COALESCE(
                    (
                        SELECT workout_exercises.muscle_group
                        FROM workout_exercises
                        WHERE workout_exercises.id =
                              workout_session_exercises.workout_exercise_id
                    ),
                    'other'
                )
                WHERE workout_exercise_id IS NOT NULL
            """)

        # Проверяем существующие столбцы таблицы упражнений сессии.
        columns = connection.execute(
            "PRAGMA table_info(workout_session_exercises)"
        ).fetchall()

        column_names = [column["name"] for column in columns]

        # Добавляем недостающие столбцы в старую базу данных.
        if "planned_sets" not in column_names:
            connection.execute("""
                ALTER TABLE workout_session_exercises
                ADD COLUMN planned_sets INTEGER NOT NULL DEFAULT 3
            """)

        if "planned_reps" not in column_names:
            connection.execute("""
                ALTER TABLE workout_session_exercises
                ADD COLUMN planned_reps TEXT NOT NULL DEFAULT '8-12'
            """)

        if "planned_weight" not in column_names:
            connection.execute("""
                ALTER TABLE workout_session_exercises
                ADD COLUMN planned_weight REAL
            """)

        if "rest_seconds" not in column_names:
            connection.execute("""
                ALTER TABLE workout_session_exercises
                ADD COLUMN rest_seconds INTEGER DEFAULT 120
            """)

        # Создаём таблицу фактически выполненных подходов.
        connection.execute("""
            CREATE TABLE IF NOT EXISTS workout_sets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_exercise_id INTEGER NOT NULL,
                set_number INTEGER NOT NULL,
                weight REAL,
                reps INTEGER,
                is_completed INTEGER NOT NULL DEFAULT 0,

                FOREIGN KEY (session_exercise_id)
                    REFERENCES workout_session_exercises(id)
                    ON DELETE CASCADE
            )
        """)

        # Календарь, питание и замеры тела создаём сразу, а не при первом запросе.
        ensure_optional_tables(connection)
