
from fastapi import APIRouter, Depends
from pydantic import BaseModel

from training.database import get_connection
from training.auth import get_current_user

router = APIRouter()


class Exercise(BaseModel):
    name: str
    muscle_group: str
    equipment: str


@router.post("/exercises")
def create_exercise(
    exercise: Exercise,
    current_user: dict = Depends(get_current_user)
):
    with get_connection() as connection:
        cursor = connection.execute(
            """
            INSERT INTO exercises (name, muscle_group, equipment, user_id)
            VALUES (?, ?, ?, ?)
            """,
            (
                exercise.name,
                exercise.muscle_group,
                exercise.equipment,
                current_user["id"]
            )
        )

        exercise_id = cursor.lastrowid

    return {
        "message": "Exercise created",
        "id": exercise_id,
        "exercise": exercise,
        "user_id": current_user["id"]
    }


@router.get("/exercises")
def get_exercises(
    current_user: dict = Depends(get_current_user)
):
    with get_connection() as connection:
        exercises = connection.execute(
            """
            SELECT id, name, muscle_group, equipment
            FROM exercises
            WHERE user_id = ?
            """,
            (current_user["id"],)
        ).fetchall()

    return [dict(exercise) for exercise in exercises]
