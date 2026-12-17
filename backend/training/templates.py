# Готовые шаблоны тренировочных программ.
# Шаблоны хранятся в коде как единый каталог для всех клиентов.
# Применение шаблона создаёт пользователю собственную копию программы,
# дней и упражнений — её можно свободно менять и удалять.

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from training.auth import get_current_user
from training.database import get_connection


router = APIRouter()


# Уровень подготовки, для которого рассчитан шаблон.
LEVELS = ("beginner", "intermediate", "advanced")

MUSCLE_GROUPS = (
    "chest",
    "back",
    "shoulders",
    "biceps",
    "triceps",
    "legs",
    "other",
)


# Каталог шаблонов: 4 популярные схемы тренировок.
PROGRAM_TEMPLATES: list[dict] = [
    {
        "id": "full-body-3",
        "title": "Full Body · 3 дня",
        "description": (
            "Три тренировки на всё тело для уверенного старта: базовые "
            "движения, умеренный объём и день отдыха между занятиями."
        ),
        "level": "beginner",
        "days": [
            {
                "name": "Всё тело A",
                "exercises": [
                    {
                        "name": "Приседания со штангой",
                        "muscle_group": "legs",
                        "sets": 3,
                        "reps": "8-12",
                        "rest_seconds": 120,
                    },
                    {
                        "name": "Жим лёжа",
                        "muscle_group": "chest",
                        "sets": 3,
                        "reps": "8-12",
                        "rest_seconds": 120,
                    },
                    {
                        "name": "Тяга штанги в наклоне",
                        "muscle_group": "back",
                        "sets": 3,
                        "reps": "8-12",
                        "rest_seconds": 120,
                    },
                    {
                        "name": "Жим гантелей стоя",
                        "muscle_group": "shoulders",
                        "sets": 3,
                        "reps": "10-12",
                        "rest_seconds": 90,
                    },
                    {
                        "name": "Планка",
                        "muscle_group": "other",
                        "sets": 3,
                        "reps": "30-45 сек",
                        "rest_seconds": 60,
                    },
                    {
                        "name": "Скручивания",
                        "muscle_group": "other",
                        "sets": 3,
                        "reps": "12-15",
                        "rest_seconds": 60,
                    },
                ],
            },
            {
                "name": "Всё тело B",
                "exercises": [
                    {
                        "name": "Румынская тяга",
                        "muscle_group": "legs",
                        "sets": 3,
                        "reps": "8-10",
                        "rest_seconds": 120,
                    },
                    {
                        "name": "Жим гантелей лёжа",
                        "muscle_group": "chest",
                        "sets": 3,
                        "reps": "10-12",
                        "rest_seconds": 90,
                    },
                    {
                        "name": "Вертикальная тяга",
                        "muscle_group": "back",
                        "sets": 3,
                        "reps": "10-12",
                        "rest_seconds": 90,
                    },
                    {
                        "name": "Махи гантелями в стороны",
                        "muscle_group": "shoulders",
                        "sets": 3,
                        "reps": "12-15",
                        "rest_seconds": 60,
                    },
                    {
                        "name": "Болгарский сплит-присед",
                        "muscle_group": "legs",
                        "sets": 3,
                        "reps": "10-12",
                        "rest_seconds": 90,
                    },
                    {
                        "name": "Подъём ног в висе",
                        "muscle_group": "other",
                        "sets": 3,
                        "reps": "10-15",
                        "rest_seconds": 60,
                    },
                ],
            },
            {
                "name": "Всё тело C",
                "exercises": [
                    {
                        "name": "Становая тяга",
                        "muscle_group": "legs",
                        "sets": 3,
                        "reps": "6-8",
                        "rest_seconds": 150,
                    },
                    {
                        "name": "Отжимания на брусьях",
                        "muscle_group": "chest",
                        "sets": 3,
                        "reps": "8-12",
                        "rest_seconds": 90,
                    },
                    {
                        "name": "Тяга верхнего блока к груди",
                        "muscle_group": "back",
                        "sets": 3,
                        "reps": "10-12",
                        "rest_seconds": 90,
                    },
                    {
                        "name": "Сгибания рук с гантелями",
                        "muscle_group": "biceps",
                        "sets": 3,
                        "reps": "10-12",
                        "rest_seconds": 60,
                    },
                    {
                        "name": "Разгибания рук на блоке",
                        "muscle_group": "triceps",
                        "sets": 3,
                        "reps": "10-12",
                        "rest_seconds": 60,
                    },
                    {
                        "name": "Выпады с гантелями",
                        "muscle_group": "legs",
                        "sets": 3,
                        "reps": "10-12",
                        "rest_seconds": 90,
                    },
                ],
            },
        ],
    },
    {
        "id": "upper-lower-4",
        "title": "Верх / Низ · 4 дня",
        "description": (
            "Две тренировки верха и две низа в неделю: больше объёма на "
            "каждую мышечную группу и гибкий график по дням."
        ),
        "level": "intermediate",
        "days": [
            {
                "name": "Верх A",
                "exercises": [
                    {
                        "name": "Жим лёжа",
                        "muscle_group": "chest",
                        "sets": 4,
                        "reps": "6-8",
                        "rest_seconds": 150,
                    },
                    {
                        "name": "Тяга штанги в наклоне",
                        "muscle_group": "back",
                        "sets": 4,
                        "reps": "8-10",
                        "rest_seconds": 120,
                    },
                    {
                        "name": "Жим гантелей сидя",
                        "muscle_group": "shoulders",
                        "sets": 3,
                        "reps": "8-12",
                        "rest_seconds": 90,
                    },
                    {
                        "name": "Подтягивания",
                        "muscle_group": "back",
                        "sets": 3,
                        "reps": "6-10",
                        "rest_seconds": 120,
                    },
                    {
                        "name": "Французский жим",
                        "muscle_group": "triceps",
                        "sets": 3,
                        "reps": "10-12",
                        "rest_seconds": 60,
                    },
                    {
                        "name": "Подъём штанги на бицепс",
                        "muscle_group": "biceps",
                        "sets": 3,
                        "reps": "10-12",
                        "rest_seconds": 60,
                    },
                ],
            },
            {
                "name": "Низ A",
                "exercises": [
                    {
                        "name": "Приседания со штангой",
                        "muscle_group": "legs",
                        "sets": 4,
                        "reps": "6-8",
                        "rest_seconds": 150,
                    },
                    {
                        "name": "Румынская тяга",
                        "muscle_group": "legs",
                        "sets": 4,
                        "reps": "8-10",
                        "rest_seconds": 120,
                    },
                    {
                        "name": "Жим ногами",
                        "muscle_group": "legs",
                        "sets": 3,
                        "reps": "10-12",
                        "rest_seconds": 90,
                    },
                    {
                        "name": "Сгибания ног лёжа",
                        "muscle_group": "legs",
                        "sets": 3,
                        "reps": "12-15",
                        "rest_seconds": 60,
                    },
                    {
                        "name": "Подъёмы на носки",
                        "muscle_group": "legs",
                        "sets": 3,
                        "reps": "15-20",
                        "rest_seconds": 60,
                    },
                    {
                        "name": "Планка",
                        "muscle_group": "other",
                        "sets": 3,
                        "reps": "40-60 сек",
                        "rest_seconds": 60,
                    },
                ],
            },
            {
                "name": "Верх B",
                "exercises": [
                    {
                        "name": "Жим гантелей лёжа",
                        "muscle_group": "chest",
                        "sets": 4,
                        "reps": "8-10",
                        "rest_seconds": 120,
                    },
                    {
                        "name": "Вертикальная тяга",
                        "muscle_group": "back",
                        "sets": 4,
                        "reps": "8-12",
                        "rest_seconds": 90,
                    },
                    {
                        "name": "Разведения гантелей лёжа",
                        "muscle_group": "chest",
                        "sets": 3,
                        "reps": "12-15",
                        "rest_seconds": 60,
                    },
                    {
                        "name": "Тяга гантели одной рукой",
                        "muscle_group": "back",
                        "sets": 3,
                        "reps": "10-12",
                        "rest_seconds": 90,
                    },
                    {
                        "name": "Махи гантелями в стороны",
                        "muscle_group": "shoulders",
                        "sets": 3,
                        "reps": "12-15",
                        "rest_seconds": 60,
                    },
                    {
                        "name": "Обратные отжимания",
                        "muscle_group": "triceps",
                        "sets": 3,
                        "reps": "10-12",
                        "rest_seconds": 60,
                    },
                ],
            },
            {
                "name": "Низ B",
                "exercises": [
                    {
                        "name": "Становая тяга",
                        "muscle_group": "legs",
                        "sets": 4,
                        "reps": "5-6",
                        "rest_seconds": 180,
                    },
                    {
                        "name": "Болгарский сплит-присед",
                        "muscle_group": "legs",
                        "sets": 3,
                        "reps": "10-12",
                        "rest_seconds": 90,
                    },
                    {
                        "name": "Разгибания ног в тренажёре",
                        "muscle_group": "legs",
                        "sets": 3,
                        "reps": "12-15",
                        "rest_seconds": 60,
                    },
                    {
                        "name": "Сгибания ног в тренажёре",
                        "muscle_group": "legs",
                        "sets": 3,
                        "reps": "12-15",
                        "rest_seconds": 60,
                    },
                    {
                        "name": "Выпады с гантелями",
                        "muscle_group": "legs",
                        "sets": 3,
                        "reps": "10-12",
                        "rest_seconds": 90,
                    },
                    {
                        "name": "Подъёмы ног в висе",
                        "muscle_group": "other",
                        "sets": 3,
                        "reps": "10-15",
                        "rest_seconds": 60,
                    },
                ],
            },
        ],
    },
    {
        "id": "push-pull-legs",
        "title": "Push / Pull / Legs",
        "description": (
            "Классический сплит на 3 дня: жимовые, тянущие и ножные "
            "тренировки с акцентом на объём и проработку деталей."
        ),
        "level": "intermediate",
        "days": [
            {
                "name": "Push",
                "exercises": [
                    {
                        "name": "Жим штанги лёжа",
                        "muscle_group": "chest",
                        "sets": 4,
                        "reps": "6-8",
                        "rest_seconds": 150,
                    },
                    {
                        "name": "Жим гантелей сидя",
                        "muscle_group": "shoulders",
                        "sets": 4,
                        "reps": "8-10",
                        "rest_seconds": 120,
                    },
                    {
                        "name": "Разведения гантелей лёжа",
                        "muscle_group": "chest",
                        "sets": 3,
                        "reps": "10-12",
                        "rest_seconds": 60,
                    },
                    {
                        "name": "Махи гантелями в стороны",
                        "muscle_group": "shoulders",
                        "sets": 3,
                        "reps": "12-15",
                        "rest_seconds": 60,
                    },
                    {
                        "name": "Французский жим",
                        "muscle_group": "triceps",
                        "sets": 3,
                        "reps": "10-12",
                        "rest_seconds": 60,
                    },
                    {
                        "name": "Разгибания рук на блоке",
                        "muscle_group": "triceps",
                        "sets": 3,
                        "reps": "10-12",
                        "rest_seconds": 60,
                    },
                ],
            },
            {
                "name": "Pull",
                "exercises": [
                    {
                        "name": "Подтягивания",
                        "muscle_group": "back",
                        "sets": 4,
                        "reps": "6-10",
                        "rest_seconds": 120,
                    },
                    {
                        "name": "Тяга штанги в наклоне",
                        "muscle_group": "back",
                        "sets": 4,
                        "reps": "8-10",
                        "rest_seconds": 120,
                    },
                    {
                        "name": "Вертикальная тяга",
                        "muscle_group": "back",
                        "sets": 3,
                        "reps": "10-12",
                        "rest_seconds": 90,
                    },
                    {
                        "name": "Тяга гантели одной рукой",
                        "muscle_group": "back",
                        "sets": 3,
                        "reps": "10-12",
                        "rest_seconds": 90,
                    },
                    {
                        "name": "Подъём штанги на бицепс",
                        "muscle_group": "biceps",
                        "sets": 3,
                        "reps": "10-12",
                        "rest_seconds": 60,
                    },
                    {
                        "name": "Сгибания рук с гантелями",
                        "muscle_group": "biceps",
                        "sets": 3,
                        "reps": "12-15",
                        "rest_seconds": 60,
                    },
                    {
                        "name": "Шраги с гантелями",
                        "muscle_group": "back",
                        "sets": 3,
                        "reps": "12-15",
                        "rest_seconds": 60,
                    },
                ],
            },
            {
                "name": "Legs",
                "exercises": [
                    {
                        "name": "Приседания со штангой",
                        "muscle_group": "legs",
                        "sets": 4,
                        "reps": "6-8",
                        "rest_seconds": 180,
                    },
                    {
                        "name": "Румынская тяга",
                        "muscle_group": "legs",
                        "sets": 4,
                        "reps": "8-10",
                        "rest_seconds": 120,
                    },
                    {
                        "name": "Жим ногами",
                        "muscle_group": "legs",
                        "sets": 3,
                        "reps": "10-12",
                        "rest_seconds": 90,
                    },
                    {
                        "name": "Болгарский сплит-присед",
                        "muscle_group": "legs",
                        "sets": 3,
                        "reps": "10-12",
                        "rest_seconds": 90,
                    },
                    {
                        "name": "Сгибания ног лёжа",
                        "muscle_group": "legs",
                        "sets": 3,
                        "reps": "12-15",
                        "rest_seconds": 60,
                    },
                    {
                        "name": "Подъёмы на носки",
                        "muscle_group": "legs",
                        "sets": 3,
                        "reps": "15-20",
                        "rest_seconds": 60,
                    },
                ],
            },
        ],
    },
    {
        "id": "home-bodyweight",
        "title": "Домашняя тренировка",
        "description": (
            "Три круговые тренировки без инвентаря: всё тело за 25–30 минут, "
            "подходит для дома, дачи и командировок."
        ),
        "level": "beginner",
        "days": [
            {
                "name": "Круг A",
                "exercises": [
                    {
                        "name": "Приседания",
                        "muscle_group": "legs",
                        "sets": 3,
                        "reps": "15-20",
                        "rest_seconds": 45,
                    },
                    {
                        "name": "Отжимания от пола",
                        "muscle_group": "chest",
                        "sets": 3,
                        "reps": "8-15",
                        "rest_seconds": 45,
                    },
                    {
                        "name": "Планка",
                        "muscle_group": "other",
                        "sets": 3,
                        "reps": "30-60 сек",
                        "rest_seconds": 45,
                    },
                    {
                        "name": "Ягодичный мост",
                        "muscle_group": "legs",
                        "sets": 3,
                        "reps": "15-20",
                        "rest_seconds": 45,
                    },
                    {
                        "name": "Обратные отжимания от опоры",
                        "muscle_group": "triceps",
                        "sets": 3,
                        "reps": "8-12",
                        "rest_seconds": 45,
                    },
                ],
            },
            {
                "name": "Круг B",
                "exercises": [
                    {
                        "name": "Выпады назад",
                        "muscle_group": "legs",
                        "sets": 3,
                        "reps": "10-12",
                        "rest_seconds": 45,
                    },
                    {
                        "name": "Отжимания с колен",
                        "muscle_group": "chest",
                        "sets": 3,
                        "reps": "10-15",
                        "rest_seconds": 45,
                    },
                    {
                        "name": "Лодочка",
                        "muscle_group": "back",
                        "sets": 3,
                        "reps": "20-30 сек",
                        "rest_seconds": 45,
                    },
                    {
                        "name": "Боковая планка",
                        "muscle_group": "other",
                        "sets": 3,
                        "reps": "20-40 сек",
                        "rest_seconds": 45,
                    },
                    {
                        "name": "Скручивания",
                        "muscle_group": "other",
                        "sets": 3,
                        "reps": "15-20",
                        "rest_seconds": 45,
                    },
                ],
            },
            {
                "name": "Круг C",
                "exercises": [
                    {
                        "name": "Приседания с паузой",
                        "muscle_group": "legs",
                        "sets": 3,
                        "reps": "12-15",
                        "rest_seconds": 45,
                    },
                    {
                        "name": "Отжимания от стены",
                        "muscle_group": "chest",
                        "sets": 3,
                        "reps": "12-20",
                        "rest_seconds": 40,
                    },
                    {
                        "name": "Подъёмы ног лёжа",
                        "muscle_group": "other",
                        "sets": 3,
                        "reps": "12-15",
                        "rest_seconds": 45,
                    },
                    {
                        "name": "Ягодичный мост на одной ноге",
                        "muscle_group": "legs",
                        "sets": 3,
                        "reps": "8-12",
                        "rest_seconds": 45,
                    },
                    {
                        "name": "Бёрпи",
                        "muscle_group": "other",
                        "sets": 3,
                        "reps": "8-10",
                        "rest_seconds": 60,
                    },
                ],
            },
        ],
    },
]


# Индекс шаблонов по id для быстрого поиска.
TEMPLATES_BY_ID = {template["id"]: template for template in PROGRAM_TEMPLATES}


# Описание шаблона для ответа API.
def serialize_template(template: dict) -> dict:
    return {
        "id": template["id"],
        "title": template["title"],
        "description": template["description"],
        "level": template["level"],
        "days_per_week": len(template["days"]),
        "days": [
            {
                "name": day["name"],
                "exercises": [dict(exercise) for exercise in day["exercises"]],
            }
            for day in template["days"]
        ],
    }


# Тело запроса на применение шаблона.
class TemplateApplyRequest(BaseModel):
    # Необязательное своё название программы.
    name: str | None = Field(default=None, min_length=1, max_length=100)


# Список готовых шаблонов программ.
@router.get("/program-templates")
def get_program_templates(
    current_user: dict = Depends(get_current_user),
):
    return [serialize_template(template) for template in PROGRAM_TEMPLATES]


# Создаём личную копию программы из шаблона.
@router.post("/program-templates/{template_id}/apply", status_code=201)
def apply_program_template(
    template_id: str,
    payload: TemplateApplyRequest | None = None,
    current_user: dict = Depends(get_current_user),
):
    template = TEMPLATES_BY_ID.get(template_id)

    if template is None:
        raise HTTPException(
            status_code=404,
            detail="Program template not found",
        )

    name = template["title"]

    if payload is not None and payload.name is not None:
        name = payload.name.strip()

        if not name:
            raise HTTPException(
                status_code=422,
                detail="Program name cannot be empty",
            )

    with get_connection() as connection:
        cursor = connection.execute(
            """
            INSERT INTO workout_programs (user_id, name, description)
            VALUES (?, ?, ?)
            """,
            (current_user["id"], name, template["description"]),
        )
        program_id = cursor.lastrowid

        for day_order, day in enumerate(template["days"], start=1):
            day_cursor = connection.execute(
                """
                INSERT INTO workout_days (program_id, name, day_order)
                VALUES (?, ?, ?)
                """,
                (program_id, day["name"], day_order),
            )
            day_id = day_cursor.lastrowid

            for exercise_order, exercise in enumerate(
                day["exercises"], start=1
            ):
                connection.execute(
                    """
                    INSERT INTO workout_exercises (
                        day_id,
                        name,
                        muscle_group,
                        sets,
                        reps,
                        weight,
                        rest_seconds,
                        exercise_order
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        day_id,
                        exercise["name"],
                        exercise["muscle_group"],
                        exercise["sets"],
                        exercise["reps"],
                        None,
                        exercise["rest_seconds"],
                        exercise_order,
                    ),
                )

        created = connection.execute(
            """
            SELECT id, name, description, created_at
            FROM workout_programs
            WHERE id = ?
            """,
            (program_id,),
        ).fetchone()

    return {
        **dict(created),
        "template_id": template_id,
        "days_count": len(template["days"]),
        "exercises_count": sum(
            len(day["exercises"]) for day in template["days"]
        ),
    }
