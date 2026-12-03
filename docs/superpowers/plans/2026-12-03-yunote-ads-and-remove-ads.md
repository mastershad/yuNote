# yuNote: баннер AdMob + «Убрать рекламу» — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Показывать один баннер AdMob над вкладками и продавать разовую покупку `remove_ads`, которая убирает рекламу навсегда для Google-аккаунта.

**Architecture:** Весь код рекламы и покупок — в `src/monetization/`. Нативные SDK спрятаны за двумя адаптерами (`BillingAdapter`, `AdsAdapter`), вся логика — в чистых функциях и Zustand-сторе, который тестируется в Jest с фейковыми адаптерами и настоящей SQLite (op-sqlite Node-фасад). Право «без рекламы» кешируется в новой таблице `app_settings` (миграция v7) и читается до первого кадра.

**Tech Stack:** React Native 0.86, TypeScript, Zustand 5, op-sqlite, Jest; новые: `react-native-google-mobile-ads` 17.x, `react-native-iap` 17.x, `react-native-nitro-modules` ≥ 0.36.5.

**Spec:** `docs/superpowers/specs/2026-12-03-yunote-ads-and-remove-ads-design.md`

## Global Constraints

- Android only, `minSdk 24`, `targetSdk 36`, пакет `com.yunote.app`; подпись и `docs/RELEASE.md`-процесс не меняются.
- Product id покупки — ровно `remove_ads` (non-consumable / in-app, не подписка).
- Только anchored adaptive баннер. Никаких interstitial / rewarded / app-open.
- Баннер не показывается, если `adsRemoved`, если UMP не разрешил запрос рекламы (`canRequestAds = false`) или открыта клавиатура.
- Если куплено — UMP и `mobileAds().initialize()` вообще не вызываются.
- Ошибки рекламы, UMP и Billing никогда не ломают старт и офлайн-работу; не загрузившийся баннер не занимает места.
- PENDING-покупка права не даёт и не подтверждается; PURCHASED без acknowledge — подтверждается.
- Успешный ответ Play без `remove_ads` → право снимается; ошибка/нет сети → кеш не трогаем.
- `maxAdContentRating = PG`, `tagForChildDirectedTreatment = false`, `tagForUnderAgeOfConsent = false`.
- Debug (`__DEV__`) — `TestIds.ADAPTIVE_BANNER`; release — `PRODUCTION_BANNER_UNIT_ID` из `src/monetization/adConfig.ts`, а пока он `null`, в release баннер не показывается.
- Все новые строки UI — ключи в `src/i18n/locales/en.ts` + перевод во всех 11 остальных каталогах; литералы в компонентах запрещены.
- Код Key Fob / sync / общих списков не трогать.

## Review Focus

1. **Холодный старт без сети и без ответа Play** — приложение открывается, заметки доступны, баннер не занимает места, кешированное право сохраняется. → тест в Task 5 (`keeps the cached entitlement when Play is unreachable`) и Task 6 (`renders the shell when monetization start rejects`).
2. **Покупка завершилась, пока приложение было закрыто** (или в другом процессе) — следующий `refresh()` на старте/foreground выдаёт право и подтверждает покупку. → Task 5 `grants and acknowledges a purchase found on refresh`.
3. **Чужие productId в ответе Play** (будущие товары, тестовые) — игнорируются, право не выдаётся. → Task 2 `ignores purchases of other products`.
4. **Нет Google Play services / UMP бросает** (устройства без GMS, сбой формы) — рекламы нет, `canRequestAds = false`, приложение работает. → Task 5 `treats a consent failure as no ads`.
5. **Двойной тап по «Убрать рекламу»** — запускается один поток покупки. → Task 5 `starts only one purchase flow at a time`.

---

### Task 1: Таблица `app_settings` (миграция v7) и репозиторий флага

**Files:**
- Modify: `src/db/connection.ts` (массив `migrations`, после версии 6)
- Create: `src/data/appSettings.ts`
- Modify: `test/db/connection.test.ts` (ожидания `user_version` 6 → 7, строки ~43 и ~138)
- Test: `test/data/appSettings.test.ts`

**Interfaces:**
- Produces:
  - `getAdsRemoved(db: OpSqliteExecutor): Promise<boolean>` — `false`, если строки нет.
  - `setAdsRemoved(db: OpSqliteExecutor, value: boolean, checkedAt: string): Promise<void>` — upsert.

- [ ] **Step 1: Write the failing tests** — в `test/data/appSettings.test.ts`, БД через `mkdtempSync(join(tmpdir(), 'yunote-settings-'))` + `openMigratedDatabase({ name: 'test.sqlite', location: dir })`, как в `test/data/lists.test.ts`:
  - `returns false before anything is stored` → `expect(await getAdsRemoved(db)).toBe(false)`
  - `round-trips true and false` → `setAdsRemoved(db, true, '2026-12-03T10:00:00.000Z')` → `true`; затем `false` → `false`
  - `stores the check time` → `SELECT updated_at FROM app_settings WHERE key = 'ads_removed'` равно переданной строке.
  - В `connection.test.ts` поменять оба ожидания `user_version` на `7`.
- [ ] **Step 2: Run** `npx jest test/data/appSettings.test.ts test/db --runInBand` → FAIL (нет модуля, `user_version` 6).
- [ ] **Step 3: Implement** миграцию `version: 7`:
  `CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)`.
  Таблица не участвует в mutation journal и sync. Значение флага хранить как `'1'`/`'0'`, upsert — `INSERT ... ON CONFLICT(key) DO UPDATE`.
- [ ] **Step 4: Run** `npx jest test/data test/db --runInBand` → PASS.
- [ ] **Step 5: Commit** — `feat(db): add app_settings table for the remove-ads entitlement`.

### Task 2: Чистая логика права и видимости баннера

**Files:**
- Create: `src/monetization/entitlement.ts`
- Test: `test/monetization/entitlement.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export const REMOVE_ADS_PRODUCT_ID = 'remove_ads';
  export interface StorePurchase { productId: string; state: 'purchased' | 'pending' | 'unknown'; acknowledged: boolean; token: string; }
  export type PurchaseQuery = { ok: true; purchases: StorePurchase[] } | { ok: false };
  export interface EntitlementDecision { adsRemoved: boolean; pending: boolean; toAcknowledge: StorePurchase[]; }
  export function resolveEntitlement(cached: boolean, query: PurchaseQuery): EntitlementDecision;
  export function shouldShowBanner(s: { adsRemoved: boolean; canRequestAds: boolean; keyboardVisible: boolean; hasUnitId: boolean }): boolean;
  ```

- [ ] **Step 1: Write the failing tests** (`p(state, acknowledged, productId = 'remove_ads')` — хелпер в тесте):
  - `keeps the cached value when the query failed`: `resolveEntitlement(true, {ok:false})` → `{adsRemoved:true, pending:false, toAcknowledge:[]}`; то же с `false`.
  - `grants on a purchased remove_ads`: `(false, ok [p('purchased', true)])` → `adsRemoved: true`, `toAcknowledge: []`.
  - `asks to acknowledge an unacknowledged purchase`: `p('purchased', false)` → `toAcknowledge` содержит её, `adsRemoved: true`.
  - `does not grant or acknowledge a pending purchase`: `(false, ok [p('pending', false)])` → `{adsRemoved:false, pending:true, toAcknowledge:[]}`.
  - `revokes when Play answers without the purchase`: `(true, ok [])` → `adsRemoved: false`.
  - `ignores purchases of other products`: `(false, ok [p('purchased', false, 'other')])` → `{adsRemoved:false, pending:false, toAcknowledge:[]}`.
  - `shouldShowBanner` — `true` только для `{adsRemoved:false, canRequestAds:true, keyboardVisible:false, hasUnitId:true}`; каждая из четырёх «плохих» комбинаций (по одному флагу) → `false`.
- [ ] **Step 2: Run** `npx jest test/monetization/entitlement.test.ts` → FAIL (нет модуля).
- [ ] **Step 3: Implement** обе функции в `src/monetization/entitlement.ts`.
- [ ] **Step 4: Run** тот же тест → PASS.
- [ ] **Step 5: Commit** — `feat(monetization): add entitlement and banner-visibility rules`.

### Task 3: Billing-адаптер на `react-native-iap`

**Files:**
- Modify: `package.json` / `package-lock.json` (`npm install react-native-iap@^17 react-native-nitro-modules@^0.37`)
- Create: `src/monetization/billing.ts`
- Create: `__mocks__/react-native-iap.js`
- Modify: `jest.config.js` (`moduleNameMapper` для `^react-native-iap$`; при необходимости — `react-native-nitro-modules` в `transformIgnorePatterns`)
- Test: `test/monetization/billing.test.ts`

**Interfaces:**
- Consumes: `StorePurchase`, `REMOVE_ADS_PRODUCT_ID` из Task 2.
- Produces:
  ```ts
  export interface BillingAdapter {
    connect(): Promise<void>;
    queryPurchases(): Promise<StorePurchase[]>;          // бросает при ошибке/нет сети
    acknowledge(purchase: StorePurchase): Promise<void>;  // non-consumable acknowledge
    buy(productId: string): Promise<void>;                // только запускает поток; результат — через слушателей
    onPurchaseUpdated(cb: (p: StorePurchase) => void): () => void;
    onPurchaseError(cb: (e: { cancelled: boolean; message: string }) => void): () => void;
    disconnect(): void;
  }
  export function mapPurchase(raw: unknown): StorePurchase; // единственное место, знающее поля react-native-iap
  export function createPlayBillingAdapter(): BillingAdapter;
  ```

- [ ] **Step 1: Install** зависимости; открыть типы установленного `react-native-iap` и выписать в комментарий в `billing.ts` реальные имена: подключение, запрос покупок, запуск покупки in-app, acknowledge non-consumable (`finishTransaction` с `isConsumable: false` или эквивалент), слушатели, поле состояния покупки, поле acknowledged, код отмены пользователем. Дальше в плане используются только наши имена.
- [ ] **Step 2: Write the failing tests** для `mapPurchase` на объектах в форме установленной версии библиотеки:
  - `maps a purchased, acknowledged Android purchase` → `{productId:'remove_ads', state:'purchased', acknowledged:true, token:'t1'}`
  - `maps a pending purchase` → `state:'pending'`, `acknowledged:false`
  - `maps an unknown state to 'unknown'`
  - и для `createPlayBillingAdapter()` поверх мока: `buy('remove_ads')` вызывает запуск in-app покупки ровно с этим sku; ошибка с кодом отмены пользователем приходит в `onPurchaseError` как `cancelled: true`.
- [ ] **Step 3: Run** `npx jest test/monetization/billing.test.ts` → FAIL.
- [ ] **Step 4: Implement** `billing.ts` и мок.
- [ ] **Step 5: Run** тест → PASS; `npm run typecheck` → без ошибок.
- [ ] **Step 6: Run** `cd android; .\gradlew.bat assembleDebug` → BUILD SUCCESSFUL (Nitro + Billing линкуются).
- [ ] **Step 7: Commit** — `feat(monetization): add Play Billing adapter over react-native-iap`.

### Task 4: Ads-адаптер (UMP + AdMob), `app.json`, конфигурация ID

**Files:**
- Modify: `package.json` / `package-lock.json` (`npm install react-native-google-mobile-ads@^17`)
- Create: `app.json`
- Create: `src/monetization/adConfig.ts`
- Create: `src/monetization/ads.ts`
- Create: `__mocks__/react-native-google-mobile-ads.js`
- Modify: `jest.config.js` (`moduleNameMapper` для `^react-native-google-mobile-ads$`)
- Modify: `android/app/proguard-rules.pro` — только если документация библиотеки этого требует
- Test: `test/monetization/ads.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // adConfig.ts
  export const PRODUCTION_BANNER_UNIT_ID: string | null = null; // владелец вставит реальный ca-app-pub-…/…
  export function bannerUnitId(isDev: boolean): string | null;  // dev → TestIds.ADAPTIVE_BANNER, release → PRODUCTION_BANNER_UNIT_ID
  // ads.ts
  export interface ConsentResult { canRequestAds: boolean; privacyOptionsRequired: boolean; }
  export interface AdsAdapter {
    gatherConsent(): Promise<ConsentResult>;   // requestInfoUpdate + форма при необходимости
    initialize(): Promise<void>;               // setRequestConfiguration(PG, child=false, underAge=false) + mobileAds().initialize()
    showPrivacyOptions(): Promise<void>;
  }
  export function createGoogleAdsAdapter(): AdsAdapter;
  ```

- [ ] **Step 1: Install**; создать `app.json`:
  ```json
  { "name": "yuNote", "displayName": "yuNote",
    "react-native-google-mobile-ads": { "android_app_id": "ca-app-pub-3940256099942544~3347511713" } }
  ```
  (тестовый App ID Google; владелец заменит на свой перед выпуском — см. Task 7). Имя `yuNote` совпадает с `AppRegistry.registerComponent` в `index.js`.
- [ ] **Step 2: Write the failing tests**:
  - `bannerUnitId(true)` === `TestIds.ADAPTIVE_BANNER` из мока; `bannerUnitId(false)` === `null`, пока `PRODUCTION_BANNER_UNIT_ID` null.
  - `PRODUCTION_BANNER_UNIT_ID` либо `null`, либо матчит `/^ca-app-pub-\d+\/\d+$/`.
  - `initialize()` вызывает `setRequestConfiguration` с `maxAdContentRating: MaxAdContentRating.PG`, `tagForChildDirectedTreatment: false`, `tagForUnderAgeOfConsent: false` **до** `initialize`.
  - `gatherConsent()` возвращает `canRequestAds` и `privacyOptionsRequired` (= статус требований privacy options `REQUIRED`) из мока UMP.
- [ ] **Step 3: Run** `npx jest test/monetization/ads.test.ts` → FAIL.
- [ ] **Step 4: Implement** `adConfig.ts`, `ads.ts`, мок.
- [ ] **Step 5: Run** тест → PASS; `npm run typecheck`; `cd android; .\gradlew.bat assembleDebug` → BUILD SUCCESSFUL, в `app/build/intermediates/merged_manifests` есть meta-data `com.google.android.gms.ads.APPLICATION_ID`.
- [ ] **Step 6: Commit** — `feat(monetization): add AdMob/UMP adapter and ad unit config`.

### Task 5: Стор монетизации

**Files:**
- Create: `src/monetization/monetizationStore.ts`
- Test: `test/monetization/monetizationStore.test.ts`

**Interfaces:**
- Consumes: `getAdsRemoved` / `setAdsRemoved` (Task 1), `resolveEntitlement` / `REMOVE_ADS_PRODUCT_ID` (Task 2), `BillingAdapter` (Task 3), `AdsAdapter` (Task 4).
- Produces:
  ```ts
  export interface MonetizationState {
    adsRemoved: boolean;
    purchasePending: boolean;
    buying: boolean;
    canRequestAds: boolean;
    privacyOptionsRequired: boolean;
    lastError: 'purchase-failed' | null;
    loadCached(): Promise<void>;      // только чтение app_settings; вызывается до первого кадра
    start(): Promise<void>;           // connect + subscribe + refresh; если !adsRemoved → gatherConsent → (canRequestAds ? initialize)
    refresh(): Promise<void>;         // queryPurchases → resolveEntitlement → setAdsRemoved + acknowledge
    buyRemoveAds(): Promise<void>;
    showPrivacyOptions(): Promise<void>;
    stop(): void;                     // снять слушателей, disconnect
  }
  export function createMonetizationStore(deps: {
    db: OpSqliteDb; billing: BillingAdapter; ads: AdsAdapter; now?: () => string;
  }): UseBoundStore<StoreApi<MonetizationState>>;
  ```

- [ ] **Step 1: Write the failing tests** — настоящая БД во временной папке (как в Task 1), фейковые адаптеры с `jest.fn()`:
  - `loadCached reads the stored flag` — `setAdsRemoved(db,true,…)` → после `loadCached()` `adsRemoved === true`, адаптеры не вызывались.
  - `keeps the cached entitlement when Play is unreachable` — кеш `true`, `queryPurchases` rejects → `adsRemoved` остаётся `true`, в БД тоже.
  - `grants and acknowledges a purchase found on refresh` — `queryPurchases` → `[purchased, acknowledged:false]` → `adsRemoved: true`, `acknowledge` вызван один раз, в БД `true`.
  - `revokes after a refund` — кеш `true`, `queryPurchases` → `[]` → `adsRemoved: false`, в БД `false`.
  - `marks a pending purchase without granting` — `[pending]` → `purchasePending: true`, `adsRemoved: false`, `acknowledge` не вызван.
  - `grants from the purchase-updated listener` — после `start()` фейк шлёт purchased → `adsRemoved: true`, acknowledge вызван.
  - `user cancel is not an error` — `onPurchaseError({cancelled:true})` → `lastError: null`, `buying: false`; не-cancel → `lastError: 'purchase-failed'`.
  - `starts only one purchase flow at a time` — два `buyRemoveAds()` подряд без завершения → `billing.buy` вызван 1 раз.
  - `skips consent and ads SDK when already purchased` — кеш `true` → после `start()` `gatherConsent` и `initialize` не вызваны.
  - `initializes ads only after consent allows` — `{canRequestAds:false}` → `initialize` не вызван; `{canRequestAds:true}` → вызван.
  - `treats a consent failure as no ads` — `gatherConsent` rejects → `start()` резолвится, `canRequestAds: false`.
  - `survives a billing connect failure` — `connect` rejects → `start()` резолвится, кеш не изменён, consent всё равно запрашивается.
- [ ] **Step 2: Run** `npx jest test/monetization/monetizationStore.test.ts --runInBand` → FAIL.
- [ ] **Step 3: Implement** стор по образцу `src/state/listsStore.ts` (`create<…>((set, get) => …)`). Ни один метод не пробрасывает ошибки адаптеров наружу.
- [ ] **Step 4: Run** тест → PASS.
- [ ] **Step 5: Commit** — `feat(monetization): add monetization store with cached entitlement`.

### Task 6: Баннер, полоска «Убрать рекламу» и подключение в приложение

**Files:**
- Create: `src/monetization/useKeyboardVisible.ts`
- Create: `src/monetization/AdBanner.tsx`
- Modify: `src/app/stores.ts` (`AppStores.monetization`, создание стора, `await loadCached()` до возврата, `stop()` в `close`)
- Modify: `App.tsx` (рендер `<AdBanner>` между `styles.content` и `styles.tabBar`; `start()` после bootstrap; `refresh()` в существующем `AppState` 'active' обработчике)
- Modify: `src/i18n/locales/en.ts` + 11 остальных каталогов
- Modify: `test/ui/appShell.test.tsx` (фейковый `monetization` в `fakeStores()`)
- Test: `test/ui/adBanner.test.tsx`

**Interfaces:**
- Consumes: `MonetizationState` (Task 5), `shouldShowBanner` (Task 2), `bannerUnitId` (Task 4).
- Produces:
  - `useKeyboardVisible(): boolean`
  - `AdBanner(props: { store: UseBoundStore<StoreApi<MonetizationState>>; palette: ThemePalette }): JSX.Element | null`
  - `AppStores.monetization: UseBoundStore<StoreApi<MonetizationState>>`
  - `createAppStores(options: { installationSyncFactory?: …; monetizationDeps?: { billing: BillingAdapter; ads: AdsAdapter } })` — по образцу существующего `installationSyncFactory`; по умолчанию `createPlayBillingAdapter()` и `createGoogleAdsAdapter()`.
  - i18n ключи (en): `'ads.removeAds': 'Remove ads'`, `'ads.privacySettings': 'Privacy settings'`, `'ads.purchasePending': 'Payment pending…'`, `'ads.purchaseFailed': "Purchase didn't go through"`.

- [ ] **Step 1: Write the failing tests** в `test/ui/adBanner.test.tsx` (фейковый стор через `create(() => ({…}))`, как в `appShell.test.tsx`; `__DEV__` в Jest = true, значит unit id есть):
  - `renders the strip and banner when ads are allowed` — находится `testID="ad-banner"` и кнопка `testID="remove-ads"`.
  - `renders nothing when ads are removed` — `adsRemoved: true` → `tree.toJSON() === null`.
  - `renders nothing until consent allows ads` — `canRequestAds: false` → null.
  - `hides while the keyboard is open` — эмит `keyboardDidShow` через мок `Keyboard` → null; `keyboardDidHide` → снова виден.
  - `collapses after a failed ad load` — вызов `onAdFailedToLoad` у мок-`BannerAd` → `ad-banner` пропадает, полоска `remove-ads` остаётся.
  - `remove ads calls buyRemoveAds` — нажатие → `buyRemoveAds` вызван.
  - `shows privacy settings only when required` — `privacyOptionsRequired: false` → нет `testID="privacy-options"`; `true` → есть, нажатие вызывает `showPrivacyOptions`.
  - `shows pending and failure messages` — `purchasePending: true` → текст `t('ads.purchasePending')`; `lastError: 'purchase-failed'` → `t('ads.purchaseFailed')`.
  - В `appShell.test.tsx`: `renders the shell when monetization start rejects` — `start` rejects → вкладки по-прежнему переключаются.
- [ ] **Step 2: Run** `npx jest test/ui --runInBand` → FAIL.
- [ ] **Step 3: Implement**. Раскладка снизу вверх: tabBar → разделитель + отступ 8dp → баннер `BannerAdSize.ANCHORED_ADAPTIVE_BANNER` → полоска с `remove-ads` (и `privacy-options`). Цвета — из `palette`. Переводы для 11 каталогов делает исполнитель (TypeScript не даст пропустить ключ).
- [ ] **Step 4: Run** `npm test -- --runInBand` → все тесты PASS; `npm run typecheck` → без ошибок.
- [ ] **Step 5: Commit** — `feat(ui): show the AdMob banner with a remove-ads strip`.

### Task 7: Тексты магазина, политика конфиденциальности, чек-лист выпуска

**Files:**
- Modify: `docs/legal/play-store-listing.md` — разделы «Краткое/Полное описание» (en-US, ru-RU), «Data safety (версия 1)», «Прочие разделы App content», «Чек-лист версии 1»
- Modify: `docs/legal/privacy-policy.md` — §3.4, §4, §5 + новый подраздел про рекламу и покупки
- Modify: `docs/RELEASE.md` — новый раздел «Реклама и покупка»

- [ ] **Step 1:** Листинг: убрать «no ads» / «без рекламы» и смежные обещания в обоих языках; добавить строку вида «Contains ads. A one-time purchase removes them.» (и перевод). Data safety: Device or other IDs (рекламный ID) и диагностика/взаимодействие с рекламой — собираются и передаются Google (AdMob), цель — реклама; покупки — через Google Play. App content: «Contains ads» = Yes, Advertising ID = используется для рекламы.
- [ ] **Step 2:** Политика: новый подраздел «Реклама (Google AdMob)» — какие данные, согласие в ЕЭЗ/UK, ссылка на политику Google, как отозвать согласие («Настройки конфиденциальности» в приложении); «Покупки (Google Play)» — yuNote не получает платёжных данных. Убрать утверждения, что рекламных SDK нет и данные не передаются рекламным сетям; разрешение `AD_ID` — в §4.
- [ ] **Step 3:** `RELEASE.md`, раздел «Реклама и покупка», чек-лист перед первым выпуском:
  - заменить тестовый App ID в `app.json` на свой из AdMob;
  - вписать `PRODUCTION_BANNER_UNIT_ID` в `src/monetization/adConfig.ts`;
  - создать in-app product `remove_ads` (one-time), цена; нужен merchant-профиль;
  - license testers + internal testing для проверки покупки;
  - исключить Россию из стран распространения (приложение и товар);
  - `app-ads.txt` на сайте разработчика из листинга;
  - формы Contains ads / Data safety / Advertising ID.
- [ ] **Step 4: Verify** `rg -n -i "no ads|без рекламы|рекламных SDK" docs/legal` → пусто.
- [ ] **Step 5: Commit** — `docs(legal): disclose AdMob ads and the remove-ads purchase`.

### Task 8: Финальная проверка release-сборки на устройстве

**Files:** нет изменений кода (только исправления, если проверка что-то найдёт).

- [ ] **Step 1: Run** `npm test -- --runInBand` → все PASS; `npm run typecheck` → чисто.
- [ ] **Step 2: Run** `cd android; .\gradlew.bat assembleRelease` → BUILD SUCCESSFUL (R8 не вырезал классы SDK).
- [ ] **Step 3:** Debug-сборка на телефоне: тестовый баннер показан на обеих вкладках, скрывается при клавиатуре и под редакторами; режим полёта + холодный старт → заметки открываются, баннера нет, места не занимает.
- [ ] **Step 4:** Release-сборка (пока `PRODUCTION_BANNER_UNIT_ID = null`) → баннера нет, полоска не показывается, приложение работает.
- [ ] **Step 5:** Покупка — только после того, как владелец создал `remove_ads` и license tester в Play Console (internal testing): купить → баннер пропал; переустановить → право вернулось без нажатий; refund в Console → после перезапуска баннер вернулся. Если Console ещё не готов — записать шаг как «не проверено» в отчёте.
