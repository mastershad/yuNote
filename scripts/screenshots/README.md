# Скриншоты для Google Play

Готовые скриншоты лежат в `assets/store-screenshots/en-US/` и `ru-RU/`. Это пять экранов на каждый язык, 1546×3090, соотношение сторон не больше 2:1, как требует Play:

1. заметки и классы;
2. заметка перетаскивается в класс;
3. открытый класс;
4. списки;
5. список с отмеченными пунктами.

Баннера на них нет. Скриншоты снимаются с release-сборки, а пока `PRODUCTION_BANNER_UNIT_ID` равен `null`, release-сборка рекламу не показывает. Так приложение выглядит у тех, кто купил «Убрать рекламу».

Все данные на скриншотах выдуманные. Скриншоты снимаются с отдельной копии приложения (`com.yunote.app.shots`), которая стоит рядом с настоящим yuNote и не видит его заметок.

## Как переснять

Нужен телефон 1440×3200 с Android 13+; координаты нажатий в `capture.sh` рассчитаны на Galaxy S20 Ultra. Телефон должен быть разблокирован, экран включён. Команды запускаются из Git Bash в корне репозитория.

1. Соберите копию для скриншотов и поставьте её рядом с настоящим приложением. Флаг `-PyunoteScreenshots` даёт пакету суффикс `.shots`, делает сборку debuggable (чтобы залить базу через `run-as`) и подписывает её отладочным ключом:

   ```bash
   (cd android && ./gradlew.bat assembleRelease -PyunoteScreenshots)
   adb install android/app/build/outputs/apk/release/app-release.apk
   adb shell monkey -p com.yunote.app.shots -c android.intent.category.LAUNCHER 1   # создаёт папку базы
   ```

   Эта сборка перезаписывает `app-release.apk`. Перед установкой на свой телефон или загрузкой в Play пересоберите обычный release.

2. Соберите демо-базы. Их создаёт слой данных самого приложения, через Jest, потому что там уже настроены TypeScript и op-sqlite для Node:

   ```bash
   T=$(mktemp -d)
   for L in en ru; do mkdir -p $T/$L; SEED_LANG=$L SEED_OUT=$T/$L npx jest --testMatch "**/scripts/screenshots/seed-demo-db.ts"; done
   ```

   `seed-demo-db.ts` не называется `*.test.ts`, поэтому `npm test` его не запускает.

3. Снимите экраны и обрежьте их:

   ```bash
   scripts/screenshots/capture.sh en en-US $T/en/yunote.sqlite $T/raw
   scripts/screenshots/capture.sh ru ru-RU $T/ru/yunote.sqlite $T/raw
   python scripts/screenshots/crop.py $T/raw assets/store-screenshots
   ```

   `crop.py` убирает строку состояния, закрашивает ручку Edge panel Samsung у правого края и расширяет края кадра до соотношения 2:1.

4. Удалите копию: `adb uninstall com.yunote.app.shots`.

Перед каждым нажатием `capture.sh` проверяет, что на экране именно копия. Если она закрылась, скрипт останавливается и не нажимает ничего в настоящем приложении.
