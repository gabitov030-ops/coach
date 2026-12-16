# Android-релиз (APK)

Инструкция для тестировщиков и сборки APK вне Google Play.

## Скачать

Готовые сборки лежат в GitHub Releases:
https://github.com/gabitov030-ops/coach/releases

Файл: `coach-<версия>.apk`, пакет `com.danil.coach`.

## Установка

1. Скачай APK на телефон с Android 7.0 и новее.
2. Открой файл. Android спросит разрешение на установку из этого источника —
   разреши для браузера или файлового менеджера.
3. Запусти Coach и зарегистрируйся. Приложение работает с production API
   `https://coach-api-gabitov.fly.dev`.

Если ранее была установлена другая версия, она обновится поверх: подпись
и package name те же.

## Что в сборке

- Главная, тренировки, питание, статистика, календарь и профиль.
- Достижения: серия недель, 12 наград и прогресс до следующей.
- Итоги тренировки с шерингом (системное меню Android).
- Тёмная и светлая темы, локальные напоминания в 09:00.

## Ограничения

- Push-уведомлений с сервера нет: только локальные напоминания,
  пока приложение установлено.
- iOS-сборки нет: для TestFlight нужен Apple Developer Program.

## Как собрать APK

```bat
eas build --profile preview --platform android
```

Профиль `preview` собирает APK с production API (`eas.json`).
После сборки ссылка на артефакт появится в выводе команды и в
[EAS Build](https://expo.dev/accounts/danil1337/projects/coach/builds).

Чтобы опубликовать релиз:

```bat
gh release create v1.0.0 coach.apk --title "Coach 1.0.0" --notes-file release-notes.md
```

`gh` должен быть авторизован в аккаунте с доступом к репозиторию.
