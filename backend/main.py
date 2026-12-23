import sqlite3
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from training.config import CORS_ORIGINS, ENVIRONMENT, UPLOADS_DIR
from training.database import get_connection, init_db
from training.exercises import router as exercises_router
from training.users import router as users_router
from training.profiles import router as profiles_router
from training.measurements import router as measurements_router
from training.progress_photos import router as progress_photos_router
from training.backup import router as backup_router
from training.workouts import router as workouts_router
from training.templates import router as templates_router
from history.sessions import router as sessions_router
from history.nutrition_extras import router as nutrition_extras_router
from history.statistics import router as statistics_router
from history.motivation import router as motivation_router
from training.notifications import router as notifications_router


# Готовим базу и папку загрузок при старте приложения.
# Так же работает и в тестах: TestClient запускает lifespan.
@asynccontextmanager
async def lifespan(_: FastAPI):
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    init_db()
    yield


app = FastAPI(
    title="Coach",
    description="Your personal training system",
    version="0.1.0",
    lifespan=lifespan,
)


# Раздаём аватары пользователей.
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)

app.mount(
    "/uploads",
    StaticFiles(directory=UPLOADS_DIR),
    name="uploads"
)


app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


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
    measurements_router,
    prefix="/users",
    tags=["Measurements"]
)

app.include_router(
    progress_photos_router,
    prefix="/users",
    tags=["Progress Photos"]
)

app.include_router(
    backup_router,
    prefix="/users",
    tags=["Backup"]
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
    templates_router,
    prefix="/training",
    tags=["Program Templates"]
)

app.include_router(
    sessions_router,
    prefix="/training",
    tags=["Workout History"]
)

app.include_router(
    nutrition_extras_router,
    prefix="/training",
    tags=["Nutrition"]
)

app.include_router(
    statistics_router,
    prefix="/training",
    tags=["Workout Statistics"]
)

app.include_router(
    motivation_router,
    prefix="/training",
    tags=["Motivation"]
)

app.include_router(
    notifications_router,
    prefix="/notifications",
    tags=["Notifications"]
)


@app.get("/")
def home():
    return {
        "message": "Welcome to Coach",
        "status": "online"
    }


# Проверка живости для мониторинга и CI.
@app.get("/health")
def health():
    try:
        with get_connection() as connection:
            connection.execute("SELECT 1").fetchone()
    except sqlite3.Error as error:
        raise HTTPException(
            status_code=503,
            detail="Database is unavailable"
        ) from error

    return {
        "status": "ok",
        "database": "ok",
        "environment": ENVIRONMENT,
        "version": app.version,
    }
