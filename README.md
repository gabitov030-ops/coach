# Coach

Мобильное приложение для тренировок и питания: Expo (React Native, TypeScript) + FastAPI (Python, SQLite).

## Структура

```
CoachMobile/
├── src/                 # мобильное приложение (Expo Router)
│   ├── app/             # экраны и навигация
│   ├── components/      # переиспользуемые компоненты
│   ├── services/        # работа с API
│   ├── contexts/        # глобальное состояние
│   └── config/          # настройки приложения
├── backend/             # FastAPI backend
│   ├── main.py          # точка входа
│   ├── training/        # пользователи, профили, программы
│   ├── history/         # тренировки, статистика, питание, календарь
│   └── coach.db         # база SQLite (не коммитится)
├── assets/              # иконки, картинки
└── app.json             # конфигурация Expo
```

## Быстрый старт

### 1. Backend

```bat
cd backend
run.bat
```

При первом запуске создастся `.venv` и установятся зависимости.
Сервер поднимется на `http://0.0.0.0:8000` (документация: `http://127.0.0.1:8000/docs`).

Настройки лежат в `backend/.env` (создаётся из `.env.example`).
Обязательная переменная — `COACH_SECRET_KEY`:

```bat
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

### 2. Мобильное приложение

```bat
npm install
npx expo start
```

Телефон и компьютер должны быть в одной Wi-Fi сети.
Адрес backend задаётся в `.env` в корне проекта:

```
EXPO_PUBLIC_API_URL=http://192.168.0.102:8000
```

Узнать IP компьютера: `ipconfig` → IPv4-адрес.
После изменения `.env` перезапусти Expo (`npx expo start -c`).

## Проверки

```bat
npx tsc --noEmit     # типы
npx expo lint        # линтер
```

## Полезное

- API: `backend/main.py` и роутеры в `backend/training`, `backend/history`.
- Все защищённые запросы требуют `Authorization: Bearer <token>`.
- Загруженные аватары: `backend/uploads/avatars` и `/uploads/...`.
