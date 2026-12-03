# Выпуск yuNote в Google Play

Первый выпуск — самостоятельное офлайн-приложение, без Key Fob. Но подпись
с первого дня настроена так, чтобы Key Fob из Play позже смог подключиться
без переустановки yuNote у пользователей.

## Ключи

| Файл | Роль | Где хранится |
|---|---|---|
| `yunote-release.keystore` (alias `yunote-release`) | **Общий ключ подписи платформы (app signing key)** для yuNote *и* будущего Key Fob в Play. RSA 2048, до 2054 г., SHA-256 `A1:2E:FD:CA:EE:1B:59:84:38:EA:DF:A8:97:CC:65:E2:6F:F3:4B:C4:3E:22:49:EB:3D:01:A7:30:49:43:83:8B` | `android/app/` (gitignored) + бэкап |
| `yunote-upload.keystore` (alias `yunote-upload`) | Upload key: им подписывается `.aab` перед загрузкой. Google снимает эту подпись и переподписывает общим ключом | `android/app/` (gitignored) + бэкап |
| `android/keystore.properties` | Указывает на upload key. Есть только на машине, с которой собираются релизы для Play | gitignored |

Бэкап обоих ключей и паролей — `Desktop\cod\Ключи\yuNote`, плюс нужна вторая
копия **вне этого компьютера**. Потеря upload key — сброс через поддержку
Google (несколько дней). Потеря общего ключа — невосстановима: Key Fob уже
не сможет получить ту же подпись.

**Почему ключ общий.** yuNote и Key Fob доверяют друг другу только через
signature-permission (`com.yunote.permission.LOCAL_TRANSPORT` и
`com.iotkeyfobplatform.permission.LOCAL_TRANSPORT_RECEIVE`), других проверок
вызывающего нет. Android выдаёт такое разрешение только приложению с тем же
сертификатом подписи. Поэтому ключ подписи должен быть у нас (а не
сгенерирован Google для одного приложения) и одинаковым у обоих приложений.

## Первичная настройка в Play Console (один раз)

1. Создать приложение `yuNote`, пакет `com.yunote.app`.
2. Release → Setup → App signing: выбрать **использовать свой ключ /
   Export and upload a key from Java keystore** (не ключ, созданный Google).
3. Скачать из Console `pepk.jar` и `encryption_public_key.pem`, затем:

   ```powershell
   java -jar pepk.jar --keystore=android\app\yunote-release.keystore --alias=yunote-release `
     --output=yunote-signing-key.zip --include-cert --rsa-aes-encryption `
     --encryption-key-path=encryption_public_key.pem
   ```

   Загрузить `yunote-signing-key.zip` (пароли — `Store-key password.txt`).
   Точные флаги и названия пунктов сверять с текущей подсказкой в Console.
4. Зарегистрировать upload key — загрузить его сертификат:

   ```powershell
   keytool -export -rfc -keystore android\app\yunote-upload.keystore -alias yunote-upload -file yunote-upload-cert.pem
   ```

5. Проверить в Console, что SHA-256 app signing key совпадает с отпечатком
   `yunote-release` из таблицы выше.

## Сборка релиза

```powershell
cd android
.\gradlew.bat bundleRelease
# -> app\build\outputs\bundle\release\app-release.aab (подписан upload key)
```

Перед каждой загрузкой увеличивать `versionCode` в `android/app/build.gradle`.

Без `keystore.properties` release-сборка подписывается общим debug-сертификатом
(для локальной разработки вместе с debug-сборкой Key Fob). Такие установки
**нельзя обновить** сборкой из Play — только удалить (с потерей локальных
данных) и поставить заново.

## Реклама и покупка

В приложении есть баннер AdMob и разовая покупка `remove_ads`, которая убирает
рекламу (дизайн: `docs/superpowers/specs/2026-12-03-yunote-ads-and-remove-ads-design.md`).
Пока не выполнены пункты ниже, release-сборка **не показывает рекламу совсем**
(`PRODUCTION_BANNER_UNIT_ID = null`), а debug-сборка показывает тестовую рекламу
Google. На своём телефоне по настоящей рекламе не нажимать — за это AdMob
блокирует аккаунт.

Чек-лист перед первым выпуском с рекламой:

- [ ] AdMob: создать приложение yuNote (Android, связать с листингом Play) и
      один баннерный ad unit.
- [ ] Заменить тестовый App ID в `app.json`
      (`react-native-google-mobile-ads.android_app_id`) на свой
      `ca-app-pub-…~…` и пересобрать (ID попадает в манифест при сборке).
- [ ] Вписать ad unit ID `ca-app-pub-…/…` в `PRODUCTION_BANNER_UNIT_ID` в
      `src/monetization/adConfig.ts`.
- [ ] AdMob → Privacy & messaging: создать сообщение GDPR (форма согласия UMP)
      для ЕЭЗ/UK/Швейцарии, иначе форма не покажется и в этих странах реклама
      будет ограничена.
- [ ] Play Console: платёжный профиль (merchant account), без него нельзя
      создать платный товар.
- [ ] Play Console → Monetize → In-app products: создать one-time product с ID
      ровно `remove_ads`, задать цену, активировать.
- [ ] Исключить Россию из стран распространения — и для приложения, и для
      товара `remove_ads`.
- [ ] License testers (Setup → License testing) + internal testing: купить,
      переустановить (покупка должна вернуться сама), сделать refund (после
      перезапуска реклама должна вернуться).
- [ ] Сайт разработчика в листинге Play + файл `app-ads.txt` в его корне
      (строку для файла даёт AdMob → Apps → app-ads.txt).
- [ ] App content: Ads = Yes, Advertising ID, Data safety — по
      `docs/legal/play-store-listing.md`; опубликовать обновлённую политику
      конфиденциальности (`docs/legal/privacy-policy.md`).

## Чек-лист воссоединения с Key Fob

Со стороны yuNote менять ничего не нужно: адрес облака yuNote получает от
Key Fob при привязке, а без Key Fob функции синхронизации просто не
запускаются. Нужно:

- [ ] Key Fob в Play создаётся с **тем же** app signing key: при настройке
      App signing загрузить через PEPK тот же `yunote-release.keystore`.
- [ ] Локальные release-сборки Key Fob, которые должны говорить с yuNote из
      Play, подписывать `yunote-release` (не debug-сертификатом).
- [ ] Cloud Platform доступна по публичному HTTPS (сейчас — Tailscale-адрес
      `*.ts.net`, из интернета недоступен).
- [ ] Обновить листинг yuNote (вернуть Key Fob и общие списки в описание) и
      форму Data safety (синхронизация начинает передавать данные).
- [ ] Политика конфиденциальности: разделы 3.2–3.3 (привязка, общие списки)
      должны указывать реального оператора сервера.
