# Google Play — листинг yuNote

Готово для копирования в Play Console → Grow → Store presence → Main store
listing. **Версия 1 — без Key Fob**: в описании нет привязки к Key Fob и общих
списков, потому что без Key Fob они недоступны. Тексты для версии с Key Fob —
в конце файла (см. также `docs/RELEASE.md`, чек-лист воссоединения).

Основной язык листинга — **English (en-US)**; русский добавляется как перевод
(Store presence → Main store listing → Manage translations). Остальные языки
интерфейса можно добавить позже тем же способом.

## Название (≤30 символов)

```
yuNote
```

## Краткое описание (≤80 символов)

en-US:

```
Offline notes and checklists. No account, no cloud — it all stays on your phone.
```

ru-RU:

```
Заметки и списки офлайн. Без аккаунта и облака — всё остаётся на телефоне.
```

## Полное описание (≤4000 символов)

en-US:

```
yuNote is a simple, private place for notes and checklists. It works fully
offline and needs no account: everything you write is stored only on your
phone.

NOTES
• Write quick notes with a title and text
• Group related notes into classes: drag one note onto another to create a
  class, drag notes in and out to reorganize
• Delete by dragging a note to the bin

CHECKLISTS
• Shopping lists, plans, to-dos — add items and check them off
• Swipe an item away to delete it, with undo if you change your mind
• See at a glance how much of each list is done

MADE FOR YOUR PHONE
• Light and dark theme, following your system setting
• Speaks your language: the interface follows your phone's language
  (English, German, Ukrainian, Russian, French, Italian, Spanish, Croatian,
  Czech, Polish, Estonian, Latvian)

PRIVATE BY DEFAULT
No account, no analytics. yuNote does not send your notes anywhere — they
never leave your device.

ADS
yuNote shows a small banner ad. A one-time purchase removes it for good on
your Google account, including after reinstalling or on a new phone.
```

ru-RU:

```
yuNote — простое и приватное место для заметок и списков. Приложение работает
полностью офлайн и не требует аккаунта: всё, что вы пишете, хранится только
на вашем телефоне.

ЗАМЕТКИ
• Быстрые заметки с заголовком и текстом
• Объединяйте связанные заметки в классы: перетащите одну заметку на другую,
  чтобы создать класс, и перемещайте заметки между классами
• Удаление — перетащите заметку в корзину

СПИСКИ
• Покупки, планы, дела — добавляйте пункты и отмечайте выполненное
• Удаление пункта свайпом, с возможностью отменить
• Сразу видно, сколько в каждом списке уже сделано

СДЕЛАНО ДЛЯ ВАШЕГО ТЕЛЕФОНА
• Светлая и тёмная тема — по настройке системы
• Говорит на вашем языке: интерфейс следует языку телефона (английский,
  немецкий, украинский, русский, французский, итальянский, испанский,
  хорватский, чешский, польский, эстонский, латышский)

ПРИВАТНОСТЬ ПО УМОЛЧАНИЮ
Без аккаунта и аналитики. yuNote никуда не отправляет ваши заметки — они не
покидают устройство.

РЕКЛАМА
В yuNote показывается небольшой рекламный баннер. Разовая покупка убирает его
навсегда для вашего Google-аккаунта — в том числе после переустановки и на
новом телефоне.
```

## Категория

**Productivity (Продуктивность).**

## Контактные данные разработчика (обязательно)

- Email: [КОНТАКТНЫЙ EMAIL]
- Политика конфиденциальности (обязательно): [URL ПОЛИТИКИ КОНФИДЕНЦИАЛЬНОСТИ]

## Графические материалы

| Актив | Требование |
|---|---|
| Иконка приложения | 512×512 PNG, 32-бит с альфа-каналом — готово: `assets/branding/play-store-icon-512.png` |
| Feature graphic | 1024×500 PNG/JPG, без прозрачности — готово: `assets/branding/feature-graphic-en.png` (en-US) и `feature-graphic-ru.png` (ru-RU); пересобрать — `python assets/branding/render_feature_graphic.py .` |
| Скриншоты телефона | 2–8 штук, JPEG/24-бит PNG, стороны 320–3840 px, длинная не больше двух коротких — готово: по 5 штук в `assets/store-screenshots/en-US/` и `ru-RU/` (1546×3090) |

Скриншоты сняты на реальном телефоне с отдельной копии приложения с
выдуманными данными, без рекламы (release без unit ID). В Play загружать по
порядку номеров в имени файла. Как переснять — `scripts/screenshots/README.md`.

## Data safety (версия 1)

Проверено по коду: без привязки к Key Fob сам yuNote не делает сетевых
запросов с вашими данными (`installationSync.flushIfEnrolled` выходит сразу,
если установка не привязана). Сетевые запросы делают только Google Mobile Ads
SDK (AdMob, вместе с формой согласия UMP) и Google Play Billing. Заметки и
списки им не передаются. Для версии 1:

- **Does your app collect or share any of the required user data types?** — Yes
  (через Google Mobile Ads SDK). Заполнять по актуальному описанию Google
  «Google Mobile Ads SDK — data disclosure» на момент отправки формы, обычно:
  - **Device or other IDs** (рекламный ID): collected + shared; цель —
    Advertising or marketing, Fraud prevention, security, and compliance;
  - **App activity → App interactions** (показы/нажатия рекламы): collected +
    shared; цель — Advertising or marketing, Analytics;
  - **App info and performance → Diagnostics**: collected; цель — Analytics;
  - **Location → Approximate location** (по IP): collected + shared; цель —
    Advertising or marketing.
  Сбор обязателен (без него реклама не показывается), но пользователь в
  ЕЭЗ/UK может отказаться от персонализации через форму согласия.
- **Purchase history**: покупку обрабатывает Google Play; yuNote видит только
  факт покупки `remove_ads` и не отправляет его никуда, поэтому отдельно не
  указывается (сверить с текущей подсказкой Play Console).
- **Data encrypted in transit** — Yes (SDK Google работают по HTTPS).
- **Deletion request** — заметки удаляются вместе с приложением или его
  данными; рекламный ID пользователь сбрасывает в настройках Android.

При выходе Key Fob форму нужно обновить (см. «Для версии с Key Fob»).

## Прочие разделы App content

- **Ads:** Yes, my app contains ads.
- **Advertising ID:** Yes — используется Google Mobile Ads SDK для рекламы
  (SDK сам добавляет разрешение `com.google.android.gms.permission.AD_ID`).
- **App access:** All functionality is available without special access (нет
  входа в аккаунт).
- **Target audience:** 18+ (или 13+, если хотите шире; детская аудитория
  влечёт дополнительные требования Families — не выбирать).
- **Content rating (IARC):** утилита/продуктивность, пользовательский контент
  не публикуется и не виден другим пользователям.

## Для версии с Key Fob (не использовать в версии 1)

Добавить в описание разделы:

```
ПРИВЯЗКА К KEY FOB (опционально)
yuNote умеет принимать структурированные действия от Key Fob в фоновом
режиме — в том числе на заблокированном телефоне. Записи, сделанные через
Key Fob, появляются в yuNote автоматически.

ОБЩИЕ И ПАРТНЁРСКИЕ СПИСКИ (опционально)
Списки можно сделать общими для нескольких участников с ролями владельца и
редактора. Изменения синхронизируются, новое поступление отмечается лёгкой
вибрацией.
```

и заменить «Приватность по умолчанию» на: без привязки к Key Fob данные не
покидают устройство; при синхронизации передаются по HTTPS и подписываются
ключом из Android Keystore.

Data safety для этой версии: собираются (опционально, только после привязки)
App activity → User-generated content (текст заметок и списков) и App info →
идентификатор установки; цель — App functionality; третьим лицам не
передаются; шифрование в транзите — да; удаление — по запросу через контакт
из политики конфиденциальности.

## Чек-лист версии 1

- [ ] Подставить `[КОНТАКТНЫЙ EMAIL]` и `[URL ПОЛИТИКИ КОНФИДЕНЦИАЛЬНОСТИ]`
- [ ] Опубликовать политику конфиденциальности по публичному URL
- [x] Иконка 512×512 (`assets/branding/play-store-icon-512.png`)
- [x] Feature graphic 1024×500 (`assets/branding/feature-graphic-en.png`, `feature-graphic-ru.png`)
- [x] Скриншоты en-US и ru-RU (`assets/store-screenshots/`)
- [ ] Data safety, Ads, Advertising ID, App access, Target audience, Content rating
- [ ] Всё из раздела «Реклама и покупка» в `docs/RELEASE.md`
- [ ] Настроить App signing со своим ключом (`docs/RELEASE.md`)
- [ ] Закрытое тестирование (для нового личного аккаунта: 12+ тестировщиков,
      14 дней подряд) → затем Production
