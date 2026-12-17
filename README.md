# Coach

Мобильное приложение для тренировок и питания: Expo (React Native, TypeScript) + FastAPI (Python, SQLite).

## Возможности v1

- **Главная** — реальные данные: активная тренировка, план на неделю, объём, питание и последние занятия.
- **Тренировки** — программы → дни → упражнения, запуск и продолжение тренировки.
- **Активная тренировка** — подходы, таймер отдыха, автосохранение и завершение.
- **Календарь** — планирование, перенос и удаление тренировок, запуск занятия.
- **Питание** — дневник по приёмам пищи, калории и БЖУ, история за 7 дней, библиотека продуктов, дневные цели.
- **Статистика** — показатели за период, активность, прогресс упражнений, нагрузка на мышцы, восстановление и личные рекорды.
- **Профиль** — аватар, личные данные, цель, смена пароля, удаление аккаунта.
- **Вес и замеры** — дневник веса и обхватов, график динамики, изменения за 30 дней, синхронизация веса с профилем.
- **Достижения** — серия тренировочных недель, 12 наград, прогресс и следующая цель.
- **Шеринг** — итоги тренировки и общий прогресс можно отправить из приложения.
- **Темы** — тёмная, светлая и системная.
- **Напоминания** — локальные уведомления о запланированных тренировках (без push-сервера).

## Надёжность и UX

- Все экраны показывают загрузку, ошибку с повтором и пустые состояния.
- При пропадании сети появляется баннер, а запросы автоматически
  продолжаются после восстановления подключения.
- Подтверждения и сообщения работают и на телефоне, и в web
  (`src/lib/dialogs.ts`).
- Неизвестные маршруты открывают понятный экран «Не найдено».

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
│   ├── main.py          # точка входа и /health
│   ├── training/        # пользователи, профили, программы, схема, стартовые данные
│   ├── history/         # тренировки, статистика, питание, календарь, мотивация
│   ├── tests/           # интеграционные тесты API (pytest)
│   ├── Dockerfile       # production-образ
│   ├── DEPLOY.md        # деплой на Fly.io / Railway / Render / VPS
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
Проверка живости: `GET http://127.0.0.1:8000/health` — статус API и базы.

Настройки лежат в `backend/.env` (создаётся из `.env.example`).
Обязательная переменная — `COACH_SECRET_KEY`:

```bat
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Дополнительно можно задать:
- `COACH_ENV` — `development` или `production` (в production запрещён ключ `change-me`);
- `COACH_DATABASE_PATH` — путь к SQLite (по умолчанию `backend/coach.db`);
- `COACH_UPLOADS_DIR` — папка загрузок (по умолчанию `backend/uploads`);
- `COACH_CORS_ORIGINS` — разрешённые источники через запятую.

Новому пользователю при регистрации автоматически создаются
стартовые библиотеки упражнений и продуктов.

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

Мобильное приложение:

```bat
npx tsc --noEmit     # типы
npm run lint         # линтер
npm test             # юнит-тесты (vitest): даты, формат, замеры
```

Backend:

```bat
cd backend
test.bat             # интеграционные тесты API
```

Тесты поднимают приложение через `TestClient` на временной базе:
регистрация и токены, профиль и аватар, программы/дни/упражнения,
полный цикл тренировки, статистика, календарь, дневник питания,
вес и замеры тела и достижения.

## CI

GitHub Actions: `.github/workflows/ci.yml`.

На каждый push в `main` и pull request запускаются две задачи:
- мобильное приложение — `npm ci`, `npm run typecheck`, `npm run lint`, `npm test` и `expo export --platform web`;
- backend — установка зависимостей и `pytest` на временной базе.

## Сборка через EAS

Проект привязан к Expo: `@danil1337/coach`
(`projectId` в `app.json`). Нужен аккаунт Expo с доступом к проекту.

```bat
npm install -g eas-cli
eas login
```

Профили в `eas.json`:
- `development` — dev client с APK, API локального backend;
- `preview` — внутренняя APK-сборка с production API;
- `production` — сборка для сторов с автоувеличением версии.

```bat
eas build --profile preview --platform android
eas build --profile production --platform android
```

`preview` собирает APK для установки вручную, `production` — AAB для Google Play.
Для публикации нужен аккаунт Google Play Developer ($25 однократно).

**iOS без Apple Developer Program.** Standalone-сборка и TestFlight требуют
платный аккаунт Apple Developer ($99/год) и подпись приложения.
До его появления iPhone тестируется через Expo Go:
`npx expo start --go --lan`, затем QR или `exp://<IP>:8081`.
Android-сборка не требует Apple-аккаунта и собирается через EAS.

Когда аккаунт появится:

```bat
eas build --profile preview --platform ios
:: или для TestFlight
eas build --profile production --platform ios
eas submit --platform ios
```

Идентификаторы приложения заданы в `app.json`:
`com.danil.coach` для iOS и Android. Их можно заменить на свои
до первой публикации.

`preview` и `production` используют `https://coach-api-gabitov.fly.dev`.
Для `development` в `eas.json` прописан локальный адрес backend.
Если IP компьютера изменился — обнови `EXPO_PUBLIC_API_URL` в `eas.json`.

`expo-build-properties` разрешает HTTP-запросы к локальному backend
на Android (`usesCleartextTraffic`) и iOS (`NSAllowsLocalNetworking`).
Перед публикацией с HTTPS эти исключения можно убрать.

### APK для тестировщиков

Готовые APK публикуются в GitHub Releases:
https://github.com/gabitov030-ops/coach/releases

Как установить сборку и как выпустить новую — `docs/ANDROID_RELEASE.md`.

### Подготовка к Google Play

- Лендинг: https://gabitov030-ops.github.io/coach/
- Политика конфиденциальности: https://gabitov030-ops.github.io/coach/privacy.html
- Тексты листинга и черновик Data Safety — `docs/PLAY_STORE_LISTING.md`
- Скриншоты 1080×1920, feature graphic и иконка 512×512 — `docs/play-assets/`

Страницы в `docs/` публикуются через GitHub Pages (ветка `main`, папка `/docs`).

## Деплой backend

Backend задеплоен на Fly.io:

- API: `https://coach-api-gabitov.fly.dev`
- проверка: `https://coach-api-gabitov.fly.dev/health`
- приложение Fly: `coach-api-gabitov`, регион `fra`, volume `coach_data` → `/data`
- production-профиль в `eas.json` уже использует этот адрес.

Обновление после изменений backend:

```bat
cd backend
fly deploy
```

Пошаговая инструкция для повторного деплоя или другой площадки:
`backend/DEPLOY.md` (Fly.io, Railway, Render или VPS).
В репозитории есть `backend/Dockerfile`, `backend/fly.toml`
и `backend/.env.production.example`.

После смены домена:
1. проверь `https://твой-домен/health`;
2. пропиши адрес в `EXPO_PUBLIC_API_URL` в `eas.json` для production;
3. создай пользователя и проверь, что данные сохраняются после редеплоя.

Для SQLite обязателен постоянный volume. Включать несколько инстансов
backend нельзя — для этого нужен PostgreSQL.

## Уведомления

В v1 используются локальные напоминания (09:00 в день запланированной тренировки).
Разрешение запрашивается только при включении тумблера в профиле.
На web уведомления отключены, приложение продолжает работать без них.
Полноценный push потребует dev build и push-сервер — это следующий этап.

## Мотивация и шеринг

- Серия считается по неделям: достаточно одной тренировки в неделю,
  текущая неделя не обнуляет серию до её окончания.
- `GET /training/motivation` возвращает серию, активность за неделю,
  суммарные показатели и 12 достижений с прогрессом и датой получения.
- Экран «Достижения» открывается с главной и из профиля.
- После завершения тренировки открываются итоги: время, объём, подходы
  и кнопка «Поделиться итогами».
- В web используется `navigator.share`, а если он недоступен — текст
  копируется в буфер обмена. На iOS и Android работает системный Share.

## Полезное

- API: `backend/main.py` и роутеры в `backend/training`, `backend/history`.
- Все защищённые запросы требуют `Authorization: Bearer <token>`.
- Загруженные аватары: `backend/uploads/avatars` и `/uploads/...`.
