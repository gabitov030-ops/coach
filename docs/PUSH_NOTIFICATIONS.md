# Push-уведомления Coach

Серверные напоминания приходят, даже когда приложение закрыто:

- **Тренировки** — в день запланированной тренировки (по умолчанию в 09:00),
  если по календарю есть событие на сегодня и нет завершённой тренировки
  по этому дню.
- **Вода** — каждые 2 часа с 10:00 до 20:00; в тексте прогресс
  «выпито / цель». Если цель по воде достигнута, напоминание пропускается.
- **Питание** — завтрак (09:00), обед (13:00) и ужин (19:00). Если приём
  уже отмечен в дневнике за сегодня, напоминание не отправляется.

Все флаги по умолчанию выключены. Время считается в часовом поясе из
профиля (`profiles.timezone`, для старых аккаунтов — `Europe/Moscow`).

## Как это работает

```
Телефон (Expo)                     Backend (FastAPI + SQLite)
  │  POST /notifications/devices        │
  │  Expo push-токен ──────────────────▶│ push_devices
  │  PATCH /notifications/settings ────▶│ push_preferences
  │                                     │
GitHub Actions (каждые 15 минут)        │
  │  POST /notifications/run ──────────▶│ выбирает слоты по локальному часу
  │  X-Push-Secret                      │ проверяет воду/еду/тренировку
  │                                     │ push_notification_log — защита от дублей
  │                                     │ Expo Push API (батчи до 100)
  │◀──────────── push-уведомление ──────│
```

- **Устройства** хранятся в `push_devices` (`user_id`, `token UNIQUE`,
  `platform`, `device_name`, `app_version`). Один и тот же токен при входе
  в другой аккаунт перепривязывается к новому пользователю.
- **Настройки** — `push_preferences`: флаги `workouts_enabled`,
  `water_enabled`, `meals_enabled`, часы тренировки, воды и приёмов пищи,
  интервал воды.
- **Журнал** — `push_notification_log` с уникальностью
  `(user_id, kind, slot, local_date)`. Запись появляется только после
  отправки, поэтому повторный запуск cron в тот же час не дублирует push.
  Записи старше 14 дней автоматически удаляются.
- **Expo Push API** вызывается из stdlib `urllib.request` (без лишних
  зависимостей), батчами до 100 сообщений. Токены с ошибкой
  `DeviceNotRegistered` удаляются из `push_devices`.

Машина Fly засыпает (`min_machines_running = 0`), поэтому рассылку запускает
не in-process планировщик, а GitHub Actions cron: первый запрос будит backend.

## API

Все пользовательские эндпоинты требуют `Authorization: Bearer <token>`.

| Метод | Путь | Назначение |
| --- | --- | --- |
| `GET` | `/notifications/settings` | Текущие настройки, время из профиля и число устройств |
| `PATCH` | `/notifications/settings` | Частичное обновление флагов и часов (0–23, интервал 1–8) |
| `POST` | `/notifications/devices` | `{token, platform, device_name?, app_version?}` — регистрация/перепривязка |
| `DELETE` | `/notifications/devices?token=...` | Отвязать устройство текущего пользователя |
| `POST` | `/notifications/test` | Тестовый push на все устройства пользователя |
| `POST` | `/notifications/run` | Запуск рассылки по расписанию |

`POST /notifications/run` закрыт секретом в заголовке `X-Push-Secret`
(переменная backend `COACH_PUSH_CRON_SECRET`). Если секрет не задан,
эндпоинт отвечает `503`. Для отладки доступны query-параметры:

- `dry_run=true` — только вернуть список назревших уведомлений, ничего
  не отправлять и не писать в журнал;
- `now=2026-01-15T06:00:00Z` — проверить расписание на конкретный момент
  (ISO-8601, без зоны считается UTC).

Пример:

```bash
curl -X POST "https://coach-api-gabitov.fly.dev/notifications/run?dry_run=true" \
  -H "X-Push-Secret: $COACH_PUSH_CRON_SECRET"
```

Ответ: `dry_run`, `checked_at`, `due[]`, `messages`, `sent`, `failed`,
`removed_devices`.

## Настройка секрета и cron

1. Сгенерируй секрет:

   ```bash
   python -c "import secrets; print(secrets.token_urlsafe(48))"
   ```

2. Пропиши его на Fly и задеплой backend:

   ```bash
   cd backend
   fly secrets set COACH_PUSH_CRON_SECRET=вставь_секрет
   fly deploy
   ```

   Дополнительно можно задать `COACH_EXPO_PUSH_URL` (по умолчанию
   `https://exp.host/--/api/v2/push/send`) — например, для прокси.

3. Добавь тот же секрет в GitHub Actions:

   ```bash
   gh secret set COACH_PUSH_CRON_SECRET --repo gabitov030-ops/coach
   ```

   При необходимости адрес API можно переопределить repository variable
   `COACH_API_URL` (по умолчанию `https://coach-api-gabitov.fly.dev`).

4. Workflow `.github/workflows/push-reminders.yml` запускается каждые
   15 минут и умеет ручной запуск (`workflow_dispatch`, в том числе
   с `dry_run`). GitHub может задерживать cron на несколько минут — для
   напоминаний это не критично, потому что срабатывание привязано к часу,
   а не к минуте.

## Firebase / FCM для Android

Expo Push на Android доставляет уведомления через FCM. Без проекта Firebase
приложение не получит Expo push-токен: `getExpoPushTokenAsync` вернёт ошибку,
и Coach автоматически переключится на локальные напоминания о тренировках
(вода и питание в этом режиме не приходят, в настройках показывается
предупреждение).

Порядок настройки (это нужно сделать один раз, вне репозитория):

1. Создай проект в [Firebase Console](https://console.firebase.google.com/)
   и добавь Android-приложение с package name `com.danil.coach`.
2. Скачай `google-services.json`, положи его в корень репозитория и укажи
   в `app.json`:

   ```json
   "android": {
     "package": "com.danil.coach",
     "googleServicesFile": "./google-services.json"
   }
   ```

   `google-services.json` не содержит приватных ключей, но при желании его
   можно не коммитить и передавать в EAS как secret file.
3. В Firebase Console: Project settings → Service accounts → Generate new
   private key. Полученный JSON — ключ сервисного аккаунта FCM V1.
4. Загрузи ключ в Expo:

   ```bash
   eas credentials --platform android
   ```

   Выбери проект `@danil1337/coach` → Push Notifications (FCM V1) →
   Upload a new service account key.
5. Пересобери APK (`eas build --profile preview --platform android`) —
   изменения `google-services.json` попадают только в новую нативную сборку.

Для iOS понадобится ключ APNs (`.p8`) в EAS credentials и платный аккаунт
Apple Developer; на web нативные push-уведомления не поддерживаются.

## Мобильное приложение

- `src/services/notifications.ts` — API настроек, получение Expo-токена,
  Android-каналы `workouts` / `water` / `meals`, регистрация и отвязка
  устройства, локальный запасной вариант напоминаний о тренировках.
- `src/components/notification-sync.tsx` — после входа загружает настройки,
  переносит старый локальный переключатель `coach_notifications_enabled`
  в `workouts_enabled`, регистрирует устройство и открывает нужный экран
  по нажатию на уведомление (`nutrition`, `calendar`, `profile`). Заменяет
  прежний `workout-reminder-sync`.
- `src/components/notification-settings-sheet.tsx` — шторка в профиле:
  переключатели типов, статус разрешения и привязки, кнопка проверочного
  push-уведомления.
- При выходе из аккаунта устройство отвязывается от пользователя.
- Если push-токен получить не удалось, тренировочные напоминания работают
  локально через `expo-notifications`; при успешной push-регистрации
  локальные дубли очищаются.

На Android проверяй уведомления на APK/dev-сборке: Expo Go для SDK 53+
не поддерживает удалённые push-уведомления.

## Бэкап

Настройки уведомлений (без токенов устройств) входят в `coach-backup.json`
в разделе `notifications`. При импорте в режиме `replace` настройки
восстанавливаются из архива; при `merge` — перезаписываются, если в архиве
они есть. Push-устройства и журнал отправок остаются привязанными
к телефону и аккаунту. При удалении аккаунта все три push-таблицы
очищаются.

## Проверки

```bash
cd backend
.venv\Scripts\python.exe -m pytest tests/test_notifications.py -q
```

Тесты подменяют `send_expo_push` и проверяют авторизацию, секрет cron,
настройки и их валидацию, upsert/перепривязку/удаление устройств,
дедупликацию, тексты и пропуски (цель по воде достигнута, приём пищи
отмечен, тренировка завершена), часовые пояса, `dry_run`,
`DeviceNotRegistered`, тестовый push, удаление аккаунта и экспорт/импорт
настроек в бэкапе.
