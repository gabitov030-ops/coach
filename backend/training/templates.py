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


# Компактная запись упражнения для шаблонов.
# Поля совпадают с тем, что отдаёт API и сохраняет применение шаблона.
def _exercise(
    name: str,
    muscle_group: str,
    sets: int,
    reps: str,
    rest_seconds: int,
) -> dict:
    return {
        "name": name,
        "muscle_group": muscle_group,
        "sets": sets,
        "reps": reps,
        "rest_seconds": rest_seconds,
    }


# Каталог шаблонов: популярные схемы для зала и дома.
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
    {
        "id": "full-body-2",
        "title": "Full Body · 2 дня",
        "description": (
            "Две тренировки на всё тело для плотного графика: только базовые "
            "движения и 40–45 минут на занятие."
        ),
        "level": "beginner",
        "days": [
            {
                "name": "Всё тело A",
                "exercises": [
                    _exercise("Приседания со штангой", "legs", 3, "8-12", 120),
                    _exercise("Жим лёжа", "chest", 3, "8-12", 120),
                    _exercise("Тяга штанги в наклоне", "back", 3, "8-12", 120),
                    _exercise("Жим гантелей стоя", "shoulders", 3, "10-12", 90),
                    _exercise("Планка", "other", 3, "30-45 сек", 60),
                ],
            },
            {
                "name": "Всё тело B",
                "exercises": [
                    _exercise("Румынская тяга", "legs", 3, "8-10", 120),
                    _exercise("Жим гантелей лёжа", "chest", 3, "10-12", 90),
                    _exercise("Вертикальная тяга", "back", 3, "10-12", 90),
                    _exercise(
                        "Болгарский сплит-присед", "legs", 3, "10-12", 90
                    ),
                    _exercise("Подъём ног в висе", "other", 3, "10-15", 60),
                ],
            },
        ],
    },
    {
        "id": "strength-3",
        "title": "Сила · 3 дня",
        "description": (
            "Силовой цикл на базовых движениях: низкие повторы, длинный отдых "
            "и постепенный рост рабочих весов."
        ),
        "level": "intermediate",
        "days": [
            {
                "name": "Присед",
                "exercises": [
                    _exercise("Приседания со штангой", "legs", 5, "5", 180),
                    _exercise("Жим лёжа", "chest", 5, "5", 180),
                    _exercise("Тяга штанги в наклоне", "back", 4, "6-8", 150),
                    _exercise("Подъём ног в висе", "other", 3, "10-15", 60),
                    _exercise("Планка", "other", 3, "45-60 сек", 60),
                ],
            },
            {
                "name": "Жим",
                "exercises": [
                    _exercise("Жим лёжа", "chest", 5, "5", 180),
                    _exercise("Жим гантелей сидя", "shoulders", 4, "6-8", 120),
                    _exercise("Подтягивания", "back", 4, "6-10", 120),
                    _exercise("Отжимания на брусьях", "chest", 3, "8-12", 90),
                    _exercise("Французский жим", "triceps", 3, "10-12", 60),
                ],
            },
            {
                "name": "Тяга",
                "exercises": [
                    _exercise("Становая тяга", "legs", 4, "5", 210),
                    _exercise("Жим гантелей лёжа", "chest", 4, "8-10", 120),
                    _exercise("Вертикальная тяга", "back", 4, "8-12", 90),
                    _exercise(
                        "Тяга гантели одной рукой", "back", 3, "10-12", 90
                    ),
                    _exercise(
                        "Подъём штанги на бицепс", "biceps", 3, "10-12", 60
                    ),
                    _exercise("Подъёмы на носки", "legs", 3, "15-20", 60),
                ],
            },
        ],
    },
    {
        "id": "ppl-6",
        "title": "Push / Pull / Legs · 6 дней",
        "description": (
            "Продвинутая версия PPL: каждая группа прорабатывается дважды "
            "в неделю, больше объёма и разнообразия упражнений."
        ),
        "level": "advanced",
        "days": [
            {
                "name": "Push A",
                "exercises": [
                    _exercise("Жим штанги лёжа", "chest", 5, "5", 180),
                    _exercise("Жим гантелей сидя", "shoulders", 4, "8-10", 120),
                    _exercise(
                        "Разведения гантелей лёжа", "chest", 3, "12-15", 60
                    ),
                    _exercise(
                        "Махи гантелями в стороны", "shoulders", 4, "12-15", 60
                    ),
                    _exercise("Французский жим", "triceps", 3, "10-12", 60),
                    _exercise(
                        "Разгибания рук на блоке", "triceps", 3, "12-15", 60
                    ),
                ],
            },
            {
                "name": "Pull A",
                "exercises": [
                    _exercise("Подтягивания", "back", 4, "6-10", 120),
                    _exercise("Тяга штанги в наклоне", "back", 4, "8-10", 120),
                    _exercise(
                        "Тяга верхнего блока к груди", "back", 3, "10-12", 90
                    ),
                    _exercise(
                        "Тяга гантели одной рукой", "back", 3, "10-12", 90
                    ),
                    _exercise(
                        "Подъём штанги на бицепс", "biceps", 4, "8-10", 90
                    ),
                    _exercise(
                        "Сгибания рук с гантелями", "biceps", 3, "12-15", 60
                    ),
                ],
            },
            {
                "name": "Legs A",
                "exercises": [
                    _exercise("Приседания со штангой", "legs", 5, "5", 180),
                    _exercise("Румынская тяга", "legs", 4, "8-10", 120),
                    _exercise("Жим ногами", "legs", 3, "10-12", 90),
                    _exercise("Сгибания ног лёжа", "legs", 3, "12-15", 60),
                    _exercise("Подъёмы на носки", "legs", 4, "15-20", 60),
                    _exercise("Планка", "other", 3, "45-60 сек", 60),
                ],
            },
            {
                "name": "Push B",
                "exercises": [
                    _exercise("Жим гантелей лёжа", "chest", 4, "8-10", 120),
                    _exercise("Жим штанги стоя", "shoulders", 4, "6-8", 150),
                    _exercise("Отжимания на брусьях", "chest", 3, "8-12", 90),
                    _exercise(
                        "Махи гантелями в стороны", "shoulders", 4, "12-15", 60
                    ),
                    _exercise(
                        "Разгибания рук над головой", "triceps", 3, "10-12", 60
                    ),
                    _exercise(
                        "Обратные отжимания", "triceps", 3, "10-12", 60
                    ),
                ],
            },
            {
                "name": "Pull B",
                "exercises": [
                    _exercise("Становая тяга", "legs", 4, "5", 210),
                    _exercise("Вертикальная тяга", "back", 4, "8-12", 90),
                    _exercise("Тяга Т-грифа", "back", 4, "8-10", 120),
                    _exercise("Шраги с гантелями", "back", 3, "12-15", 60),
                    _exercise(
                        "Подъём гантелей на бицепс с супинацией",
                        "biceps",
                        3,
                        "10-12",
                        60,
                    ),
                    _exercise("Скручивания", "other", 3, "15-20", 60),
                ],
            },
            {
                "name": "Legs B",
                "exercises": [
                    _exercise("Румынская тяга", "legs", 4, "8-10", 120),
                    _exercise(
                        "Болгарский сплит-присед", "legs", 4, "10-12", 90
                    ),
                    _exercise(
                        "Разгибания ног в тренажёре", "legs", 3, "12-15", 60
                    ),
                    _exercise(
                        "Сгибания ног в тренажёре", "legs", 3, "12-15", 60
                    ),
                    _exercise("Выпады с гантелями", "legs", 3, "10-12", 90),
                    _exercise("Подъёмы ног в висе", "other", 3, "10-15", 60),
                ],
            },
        ],
    },
    {
        "id": "split-5",
        "title": "Сплит · 5 дней",
        "description": (
            "Классический бодибилдинг-сплит: отдельный день на каждую группу, "
            "много объёма и акцент на детализацию мышц."
        ),
        "level": "advanced",
        "days": [
            {
                "name": "Грудь",
                "exercises": [
                    _exercise("Жим штанги лёжа", "chest", 4, "6-8", 150),
                    _exercise("Жим гантелей лёжа", "chest", 4, "8-10", 120),
                    _exercise(
                        "Разведения гантелей лёжа", "chest", 3, "12-15", 60
                    ),
                    _exercise("Отжимания на брусьях", "chest", 3, "8-12", 90),
                    _exercise("Планка", "other", 3, "45-60 сек", 60),
                ],
            },
            {
                "name": "Спина",
                "exercises": [
                    _exercise("Подтягивания", "back", 4, "6-10", 120),
                    _exercise("Тяга штанги в наклоне", "back", 4, "8-10", 120),
                    _exercise("Вертикальная тяга", "back", 3, "10-12", 90),
                    _exercise(
                        "Тяга гантели одной рукой", "back", 3, "10-12", 90
                    ),
                    _exercise("Шраги с гантелями", "back", 3, "12-15", 60),
                ],
            },
            {
                "name": "Плечи",
                "exercises": [
                    _exercise("Жим штанги стоя", "shoulders", 4, "6-8", 150),
                    _exercise(
                        "Махи гантелями в стороны", "shoulders", 4, "12-15", 60
                    ),
                    _exercise(
                        "Махи гантелями в наклоне", "shoulders", 4, "12-15", 60
                    ),
                    _exercise("Шраги с гантелями", "back", 3, "12-15", 60),
                    _exercise("Планка", "other", 3, "45-60 сек", 60),
                ],
            },
            {
                "name": "Ноги",
                "exercises": [
                    _exercise("Приседания со штангой", "legs", 4, "6-8", 180),
                    _exercise("Румынская тяга", "legs", 4, "8-10", 120),
                    _exercise("Жим ногами", "legs", 3, "10-12", 90),
                    _exercise(
                        "Разгибания ног в тренажёре", "legs", 3, "12-15", 60
                    ),
                    _exercise("Сгибания ног лёжа", "legs", 3, "12-15", 60),
                    _exercise("Подъёмы на носки", "legs", 4, "15-20", 60),
                ],
            },
            {
                "name": "Руки",
                "exercises": [
                    _exercise(
                        "Подъём штанги на бицепс", "biceps", 4, "8-10", 90
                    ),
                    _exercise(
                        "Сгибания рук с гантелями", "biceps", 3, "10-12", 60
                    ),
                    _exercise("Французский жим", "triceps", 4, "8-10", 90),
                    _exercise(
                        "Разгибания рук на блоке", "triceps", 3, "12-15", 60
                    ),
                    _exercise(
                        "Обратные отжимания", "triceps", 3, "10-12", 60
                    ),
                    _exercise("Скручивания", "other", 3, "15-20", 60),
                ],
            },
        ],
    },
    {
        "id": "home-dumbbell-3",
        "title": "Дом с гантелями · 3 дня",
        "description": (
            "Три тренировки на всё тело с парой гантелей: заменяют зал дома "
            "и не требуют сложного инвентаря."
        ),
        "level": "intermediate",
        "days": [
            {
                "name": "Всё тело A",
                "exercises": [
                    _exercise(
                        "Приседания с гантелями", "legs", 4, "10-12", 90
                    ),
                    _exercise("Жим гантелей лёжа", "chest", 4, "8-12", 90),
                    _exercise(
                        "Тяга гантели одной рукой", "back", 4, "10-12", 90
                    ),
                    _exercise("Жим гантелей стоя", "shoulders", 3, "10-12", 60),
                    _exercise("Выпады с гантелями", "legs", 3, "10-12", 90),
                    _exercise("Планка", "other", 3, "30-45 сек", 45),
                ],
            },
            {
                "name": "Всё тело B",
                "exercises": [
                    _exercise(
                        "Румынская тяга с гантелями", "legs", 4, "10-12", 90
                    ),
                    _exercise(
                        "Отжимания с ногами на опоре", "chest", 4, "8-12", 60
                    ),
                    _exercise(
                        "Тяга гантелей в наклоне", "back", 4, "10-12", 90
                    ),
                    _exercise(
                        "Махи гантелями в стороны", "shoulders", 3, "12-15", 45
                    ),
                    _exercise(
                        "Ягодичный мост с гантелью", "legs", 3, "12-15", 60
                    ),
                    _exercise("Подъём ног лёжа", "other", 3, "12-15", 45),
                ],
            },
            {
                "name": "Всё тело C",
                "exercises": [
                    _exercise(
                        "Болгарский сплит-присед с гантелями",
                        "legs",
                        4,
                        "8-12",
                        90,
                    ),
                    _exercise("Жим гантелей сидя", "shoulders", 4, "8-12", 90),
                    _exercise(
                        "Тяга гантелей к поясу в наклоне",
                        "back",
                        4,
                        "10-12",
                        90,
                    ),
                    _exercise(
                        "Разведения гантелей лёжа", "chest", 3, "12-15", 60
                    ),
                    _exercise(
                        "Сгибания рук с гантелями", "biceps", 3, "10-12", 45
                    ),
                    _exercise(
                        "Разгибания рук с гантелью из-за головы",
                        "triceps",
                        3,
                        "10-12",
                        45,
                    ),
                ],
            },
        ],
    },
    {
        "id": "lower-glutes-3",
        "title": "Ноги и ягодицы · 3 дня",
        "description": (
            "Три нижние тренировки с акцентом на ягодицы и заднюю поверхность "
            "бедра: сила, форма и контроль техники."
        ),
        "level": "intermediate",
        "days": [
            {
                "name": "Присед",
                "exercises": [
                    _exercise("Приседания со штангой", "legs", 4, "8-10", 150),
                    _exercise(
                        "Болгарский сплит-присед", "legs", 4, "10-12", 90
                    ),
                    _exercise("Жим ногами", "legs", 3, "12-15", 90),
                    _exercise(
                        "Разгибания ног в тренажёре", "legs", 3, "12-15", 60
                    ),
                    _exercise("Подъёмы на носки", "legs", 4, "15-20", 60),
                ],
            },
            {
                "name": "Тяга",
                "exercises": [
                    _exercise("Румынская тяга", "legs", 4, "8-10", 120),
                    _exercise(
                        "Ягодичный мост со штангой", "legs", 4, "10-12", 90
                    ),
                    _exercise("Сгибания ног лёжа", "legs", 4, "12-15", 60),
                    _exercise(
                        "Отведение ноги в кроссовере", "legs", 3, "12-15", 60
                    ),
                    _exercise("Планка", "other", 3, "45-60 сек", 60),
                ],
            },
            {
                "name": "Смешанный",
                "exercises": [
                    _exercise("Становая тяга сумо", "legs", 4, "8-10", 150),
                    _exercise("Выпады с гантелями", "legs", 4, "10-12", 90),
                    _exercise("Жим ногами", "legs", 3, "12-15", 90),
                    _exercise(
                        "Ягодичный мост на одной ноге", "legs", 3, "10-12", 60
                    ),
                    _exercise("Скручивания", "other", 3, "15-20", 60),
                ],
            },
        ],
    },
    {
        "id": "cardio-core-3",
        "title": "Кардио и кор · 3 дня",
        "description": (
            "Короткие круговые тренировки без инвентаря: пульс, выносливость "
            "и мышцы кора за 20–25 минут."
        ),
        "level": "beginner",
        "days": [
            {
                "name": "Кардио-круг",
                "exercises": [
                    _exercise("Джампинг-джек", "other", 3, "30-40 сек", 30),
                    _exercise("Бёрпи", "other", 3, "8-12", 45),
                    _exercise("Скалолаз", "other", 3, "30-40 сек", 30),
                    _exercise("Приседания", "legs", 3, "15-20", 30),
                    _exercise("Планка", "other", 3, "30-45 сек", 30),
                ],
            },
            {
                "name": "Кор и ноги",
                "exercises": [
                    _exercise("Высокие колени", "other", 3, "30-40 сек", 30),
                    _exercise("Выпады назад", "legs", 3, "10-12", 30),
                    _exercise("Скручивания", "other", 3, "15-20", 30),
                    _exercise("Ягодичный мост", "legs", 3, "15-20", 30),
                    _exercise("Боковая планка", "other", 3, "20-30 сек", 30),
                ],
            },
            {
                "name": "Интервалы",
                "exercises": [
                    _exercise("Бёрпи", "other", 4, "8-10", 45),
                    _exercise("Джампинг-джек", "other", 3, "30-40 сек", 30),
                    _exercise("Скалолаз", "other", 3, "30-40 сек", 30),
                    _exercise("Русские скручивания", "other", 3, "15-20", 30),
                    _exercise("Подъёмы ног лёжа", "other", 3, "12-15", 30),
                    _exercise("Планка", "other", 3, "40-60 сек", 30),
                ],
            },
        ],
    },
    {
        "id": "healthy-back-3",
        "title": "Здоровая спина · 3 дня",
        "description": (
            "Мягкая программа для осанки и спины: укрепляем кор, ягодицы "
            "и стабилизаторы. При болях или травмах сначала к врачу."
        ),
        "level": "beginner",
        "days": [
            {
                "name": "Осанка",
                "exercises": [
                    _exercise("Кошка-корова", "other", 3, "8-10", 30),
                    _exercise("Птица-собака", "other", 3, "8-10", 30),
                    _exercise("Ягодичный мост", "legs", 3, "15-20", 45),
                    _exercise("Лодочка", "back", 3, "20-30 сек", 30),
                    _exercise("Планка", "other", 3, "20-40 сек", 30),
                ],
            },
            {
                "name": "Спина и руки",
                "exercises": [
                    _exercise("Тяга резинки к поясу", "back", 3, "12-15", 45),
                    _exercise(
                        "Разведения рук с резинкой", "shoulders", 3, "12-15", 45
                    ),
                    _exercise("Отжимания от стены", "chest", 3, "12-20", 45),
                    _exercise(
                        "Ягодичный мост на одной ноге", "legs", 3, "8-12", 45
                    ),
                    _exercise("Боковая планка", "other", 3, "20-30 сек", 30),
                ],
            },
            {
                "name": "Ноги и кор",
                "exercises": [
                    _exercise("Приседания", "legs", 3, "12-15", 45),
                    _exercise("Выпады назад", "legs", 3, "10-12", 45),
                    _exercise("Подъёмы ног лёжа", "other", 3, "12-15", 45),
                    _exercise("Кошка-корова", "other", 3, "8-10", 30),
                    _exercise("Планка", "other", 3, "30-45 сек", 30),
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
