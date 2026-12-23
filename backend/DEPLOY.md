# Деплой backend Coach

Backend — FastAPI + SQLite. Для production нужен HTTPS-домен,
постоянный volume для базы и один экземпляр приложения:
SQLite не рассчитан на несколько машин одновременно.

## Текущий деплой

| Что | Значение |
| --- | --- |
| API | `https://coach-api-gabitov.fly.dev` |
| Health | `https://coach-api-gabitov.fly.dev/health` |
| Fly app | `coach-api-gabitov` |
| Регион | `fra` |
| Volume | `coach_data` → `/data` |
| EAS production | `EXPO_PUBLIC_API_URL=https://coach-api-gabitov.fly.dev` |

Обновить backend после изменений:

```bat
cd backend
fly deploy
```

## Что понадобится

- аккаунт хостинга (Fly.io, Railway, Render или свой VPS);
- постоянный диск/volume, смонтированный в `/data`;
- секрет `COACH_SECRET_KEY` — сгенерировать:
  `python -c "import secrets; print(secrets.token_urlsafe(48))"`;
- секрет `COACH_PUSH_CRON_SECRET` — для рассылки push-напоминаний по cron
  (`POST /notifications/run`, подробности в `docs/PUSH_NOTIFICATIONS.md`);
- после деплоя прописать публичный `https://...` адрес в мобильном приложении:
  `EXPO_PUBLIC_API_URL` в `.env` или в EAS Environment.

## Вариант 1. Fly.io

```bat
powershell -Command "iwr https://fly.io/install.ps1 -useb | iex"
fly auth login
cd backend
fly launch --no-deploy
```

Если имя `coach-api` занято, поменяй `app` в `fly.toml`.
При запуске откажись от Postgres — проекту нужен только volume.

```bat
fly volumes create coach_data --size 1 --region fra
fly secrets set COACH_SECRET_KEY=вставь_сгенерированный_ключ
fly secrets set COACH_PUSH_CRON_SECRET=вставь_секрет_push_рассылки
fly deploy
```

Проверка:

```bat
curl https://coach-api.fly.dev/health
```

`fly.toml` уже содержит volume `/data`, HTTPS и health-check `/health`.

## Вариант 2. Railway

1. Запушь репозиторий на GitHub и создай проект из репозитория.
2. Root Directory: `backend`.
3. Railway сам найдёт `Dockerfile`.
4. Добавь Volume и смонтируй его в `/data`.
5. Variables:
   - `COACH_ENV=production`
   - `COACH_SECRET_KEY=...`
   - `COACH_PUSH_CRON_SECRET=...`
   - `COACH_DATABASE_PATH=/data/coach.db`
   - `COACH_UPLOADS_DIR=/data/uploads`
6. Сгенерируй публичный домен и проверь `/health`.

## Вариант 3. Render

1. New → Web Service → репозиторий.
2. Root Directory: `backend`, Runtime: Docker.
3. Добавь Persistent Disk, mount path `/data` (на бесплатном тарифе диска нет —
   без него база будет пропадать при редеплое).
4. Environment:
   - `COACH_ENV=production`
   - `COACH_SECRET_KEY=...`
   - `COACH_PUSH_CRON_SECRET=...`
   - `COACH_DATABASE_PATH=/data/coach.db`
   - `COACH_UPLOADS_DIR=/data/uploads`
5. Health Check Path: `/health`.

## Вариант 4. Свой VPS

```bat
cd backend
docker build -t coach-api .
docker run -d --name coach-api --restart unless-stopped ^
  -p 8000:8000 ^
  -v coach_data:/data ^
  --env-file .env.production ^
  coach-api
```

Сверху поставь Caddy или Nginx с HTTPS и проксированием на `127.0.0.1:8000`.

## Проверка после деплоя

```bat
curl https://твой-домен/health
```

Ожидаемый ответ:

```json
{"status":"ok","database":"ok","environment":"production","version":"0.1.0"}
```

Затем создай пользователя через приложение и проверь вход,
тренировку и питание. Данные должны сохраняться после редеплоя —
это главный признак того, что volume подключён правильно.

## CORS

Мобильному приложению CORS не нужен. Если появится web-версия,
укажи её origin:

```
COACH_CORS_ORIGINS=https://app.example.com
```

## Ограничения v1

- SQLite и один инстанс: не включай горизонтальное масштабирование.
- Для нескольких инстансов или большой нагрузки нужен PostgreSQL.
- Push-напоминания отправляет GitHub Actions cron (`push-reminders.yml`)
  через `POST /notifications/run` с секретом `COACH_PUSH_CRON_SECRET`:
  машина Fly может спать, поэтому in-process планировщик не используется.
  Настройка секрета и Firebase/FCM описана в `docs/PUSH_NOTIFICATIONS.md`.
- HTTP разрешён только для локальной разработки. Публичный backend — только HTTPS.
