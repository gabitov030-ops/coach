
import os
from pathlib import Path

from dotenv import load_dotenv

# Загружаем локальные переменные окружения до импорта модулей,
# которые читают настройки при старте (например, training.auth).
load_dotenv(Path(__file__).resolve().parent / ".env")

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from training.exercises import router as exercises_router
from training.users import router as users_router
from training.database import init_db
from training.profiles import router as profiles_router
from training.workouts import router as workouts_router
from history.sessions import router as sessions_router
from history.statistics import router as statistics_router
from fastapi.staticfiles import StaticFiles

app = FastAPI(
    title="Coach",
    description="Your personal training system",
    version="0.1.0"
)

UPLOADS_DIR = Path(__file__).resolve().parent / "uploads"
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)

app.mount(
    "/uploads",
    StaticFiles(directory=UPLOADS_DIR),
    name="uploads"
)

CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "COACH_CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:8081,http://127.0.0.1:8081",
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

init_db()

app.include_router(
    exercises_router,
    prefix="/training",
    tags=["Training"]
)

app.include_router(
    profiles_router,
    prefix="/users",
    tags=["Profiles"]
)

app.include_router(
    users_router,
    prefix="/auth",
    tags=["Authentication"]
)

app.include_router(
    workouts_router,
    prefix="/training",
    tags=["Workouts"]
)

app.include_router(
    sessions_router,
    prefix="/training",
    tags=["Workout History"]
)

app.include_router(
    statistics_router,
    prefix="/training",
    tags=["Workout Statistics"]
)


@app.get("/")
def home():
    return {
        "message": "Welcome to Coach",
        "status": "online"
    }
