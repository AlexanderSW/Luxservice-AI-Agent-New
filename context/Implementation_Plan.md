# Luxservice AI Agent — план реалізації поетапно

Статус: `Proposed`. База: [LuxServis_Telegram_Assistant_Make_Architecture.md](../LuxServis_Telegram_Assistant_Make_Architecture.md) (розділи 1–18) та [context/Agent_Design.md](Agent_Design.md). Цей документ — виконавчий план: що робити в якому порядку, з чого складається "готово" на кожному етапі та що явно НЕ робити.

Поточний стан на момент написання: сценарій `[DEV] Luxservice AI Agent` (ID `7506207`) у Make містить лише `placeholder:Placeholder` і порожній `ai-local-agent:RunLocalAIAgent` без `tools`, без `connection`, `sequential: false`, `scheduling.interval: 900` (не instant). Локально вже підготовлені: `config/agent_config.json`, `prompts/agent/system.md`, `prompts/shared/parser.md` (legacy-референс), `schemas/agent_output.schema.json`, `schemas/dialog_state.schema.json`, `config/car_selection.json`, `config/dialogue_policy.json`, портовані `make/modules/*.js`, `tests/fixtures/rag_evaluation_cases.json`.

---

## Наскрізні правила виконання (діють на всіх етапах)

1. Перед будь-якою зміною живого DEV-сценарію — inspect поточного blueprint через Make MCP + backup у `make/DEV/backups/` (AGENTS.md, розділ "Make safety").
2. Одна фокусна зміна за раз; не змінювати STAGE (`5952750`) чи PROD (`6749835`) legacy-проєкту і не чіпати STAGE/PROD цього проєкту без окремого дозволу.
3. Не розкривати webhook URL, токени, API-ключі чи реальні дані клієнтів у файлах цього репозиторію.
4. Telegram-сценарій — `instant`/`sequential: true` (поточний скелет це порушує, виправити на Етапі 1).
5. Тести й `scripts/validate-project.ps1` не запускаються з власної ініціативи — лише за прямим проханням користувача.
6. Кожен етап вважається завершеним лише коли виконано пункт "Definition of Done" — не переходити далі "про всяк випадок".

---

## Етап 0 — Рішення, які потрібні від власника проєкту (блокує Етап 2+)

Без відповідей на ці пункти неможливо підключити агента до реального Telegram/LLM. Локальну підготовку (Етап 1) можна робити паралельно.

| # | Питання | Чому важливо |
|---|---|---|
| 0.1 | Яке LLM-з'єднання для `ai-local-agent:RunLocalAIAgent` (OpenAI / Anthropic / інше)? Модуль вимагає `makeConnectionId`, якого зараз немає. | Без цього агент не запуститься навіть у мінімальному вигляді. |
| 0.2 | Новий DEV Telegram-бот (окремий токен) чи існуючий DEV-бот legacy-проєкту? | AGENTS.md і Agent_Design.md наполягають не використовувати legacy DEV-бота одночасно з новим сценарієм — конфлікт вебхуків. |
| 0.3 | Data Store / Google Sheets для DEV: нові копії чи ті самі, що в legacy DEV? | Впливає на ізоляцію тестових даних від реальних лідів. |
| 0.4 | Підтвердити обсяг мов: uk/ru/en обов'язкові з Етапу 1, чи можна почати з uk+ru? | Впливає на обсяг regression-тестів з першого релізу. |
| 0.5 | Де зберігати group chat ID менеджерів і чи є allow-list менеджерів (legacy-баг: hardcoded ID без allow-list)? | Потрібно для `HandoffToManager` (Етап 5). |

---

## Етап 1 — Локальний фундамент і guardrails (без живих змін у Make, окрім конфігурації самого скелету)

Мета: усе, що можна підготувати й перевірити локально, перш ніж чіпати живий сценарій.

- [ ] Звірити `prompts/agent/system.md` з правилами 18.1–18.4 цього плану (заборона вигадування для FAQ/умов, мова відповіді, merge-семантика стану) — оновити формулювання, якщо чогось бракує.
- [ ] Звірити `schemas/agent_output.schema.json`: чи є поля `handoff_reason`, `session_update` (об'єкт, не рядок — legacy-баг 13 з аудиту: `recommended_cars` зберігав неструктурований текст).
- [ ] Звірити `schemas/dialog_state.schema.json` на предмет merge-семантики (яке поле обов'язкове, яке nullable).
- [ ] Портувати з legacy тестовий runner для `tests/fixtures/rag_evaluation_cases.json` (у legacy — `tests/rag-evaluation-dataset.test.mjs`); зараз у новому репозиторії є лише фікстура, самого runner-а ще немає.
- [ ] Виправити скелет blueprint: `sequential: true`, `scheduling: instant` (наразі `interval: 900`).
- [ ] Зафіксувати в `config/agent_config.json` остаточний список tools Етапу 2–3 (`search_catalog`, `get_dialog_state`, `save_dialog_state`) зі статусом `in_progress`.

**Definition of Done:** промпт, схеми й конфіги узгоджені з розділом 18 архітектурного документа; runner для RAG-набору існує локально (ще без реального бота — можна запускати на заглушках); blueprint-скелет виправлений і готовий до backup+import.

---

## Етап 2 — Gateway MVP: Telegram → Agent → відповідь (без інструментів)

Мета: підтвердити з'єднання, пам'ять діалогу (`threadId`) і структурований вивід — без бізнес-логіки.

- [ ] Backup поточного `make/DEV/DEV_Luxservice_AI_Agent.blueprint.json` через live export.
- [ ] Додати `Telegram Bot → Watch Updates` (Етап 0.2 — новий DEV-бот).
- [x] Додати Data Store `processed_updates` (dedup по `update_id`) — окремий store id `194862` (не reuse legacy). Data Store сесії клієнта (`chat_id`) — **відкладено до Етапу 4**; для MVP пам'ять діалогу забезпечує лише `threadId` агента.
- [x] Налаштувати `RunLocalAIAgent`: `connection` = OpenAI id `7642218` ("My OpenAI connection", Етап 0.1), `threadId = chat.id`, `system_prompt` = спрощена MVP-версія `prompts/agent/system.md` (без tool-інструкцій), `outputType = make-schema` з inline-схемою (не reusable Data Structure), `iterationsFromHistoryCount = 10`, `defaultModel = gpt-4o-mini` (НЕ RPC-дефолт `gpt-6-astra` — reasoning-модель, дорожча і потребує верифікованої OpenAI-організації; власник підтвердив вибір), tools = `[]`.
- [x] Додано **гарантований fallback**: `SendReplyMessage.text = {{ifempty(1.jsonResponse.reply_text; "canned-текст")}}`.
- [x] `Telegram Bot → Send a Text Message`.
- [x] Deterministic-роутинг `/start`/`/reset` через `builtin:BasicRouter` (id 14) — реалізовано одразу в Етапі 2, а не окремо.
- [x] Ручний тест у живому DEV-боті (`@LuxserviceNew_bot`) підтвердив: агент відповідає, `/start`/`/reset` обробляються без LLM.

**Definition of Done — ✅ закрито 2026-09-22.** Живий сценарій `7506207`: `telegram:WatchUpdates`(10) → `datastore:ExistRecord`(11) → filter → `datastore:AddRecord`(12) → `builtin:BasicRouter`(14) з трьома гілками (`/start`→15, `/reset`→16, інше→агент(1)+`SendReplyMessage`(13)). `sequential:true`, `instant:true`, scheduling `immediately`. Локальний `make/DEV/DEV_Luxservice_AI_Agent.blueprint.json` звірено з live — ідентичний.

**Знайдені й виправлені live-баги (важливо для майбутніх правок blueprint через Make MCP):**

1. Filter-оператор `"o": "boolean:false"` — НЕ існує в Make, ламає фільтр мовчки (Make рендерить нерозпізнану мітку `##filter.boolean:false.label`, бандли блокуються без помилки). Робочий еквівалент: `{"a": "{{X.boolField}}", "o": "text:notequal", "b": "true"}`.
2. `RunLocalAIAgent` вимагає явного `defaultModel` у `mapper`. `validate_module_configuration` показує його як "appliedDefault" — це **лише симуляція**; реальний збережений blueprint без явного поля падає в рантаймі з `400 DataError: config.llmConfig.llmModel Required`. Завжди задавати `defaultModel` явно.
3. Прапорці `isinvalid`/`isActive`/`islinked` з `scenarios_get` можуть бути тимчасово застарілими (спостерігалось після конкурентних правок через UI + API); авторитетне джерело правди — execution log (`executions_list`/`executions_get-detail`) і сам факт живих виконань, а не ці прапорці.
4. "Replay run" у Make UI форсує виконання повз наші власні dedup-фільтри аж до реального обмеження на рівні Data Store ("Duplicate key error") — це очікувано для replay одного й того самого update_id, не баг логіки дедупу.

---

## Етап 3 — `SearchCars` (`search_catalog`) і кнопки вибору авто

**Статус: `search_catalog` + `pick_random_cars` задеплоєно й живі в сценарії 7506207 (2026-09-22). Кнопки вибору й GetCarDetails — ще ні.**

### Каталог (розвідано через `google-sheets:listSheets`/`getSheetContent`)

- Google Sheets ID: `1thzqT25nwcUKHh-DIHxrgSuqwe0tacJ-Tq0YCQNJqbw` ("Авто LuxServis DEV").
- Вкладки: **"Авто LuxServis"** (основна, 22 колонки, потрібна нам), "Підсумок", "Примітки", "Rental services" (не потрібні для пошуку).
- Колонки вкладки "Авто LuxServis" (0-indexed від A):
  `A` Марка/модель · `B` Клас · `C` Кількість місць · `D` Коробка передач · `E` Витрата пального · `F` Ціна від · `G` Застава · `H` Мінімальний строк оренди · `I` З водієм · `J` Виїзд за кордон · `K` **Статус наявності** (напр. `"Активно на сайті"` — фільтр доступності) · `L` Коментар менеджера · `M` Джерело · `N` Синоніми · `O` **Теги** (основне поле пошуку — той самий словник тегів, що в `prompts/shared/parser.md`: `suv, sedan, minivan, city, family, wedding, ...`) · `P` Посилання на авто · `Q` Фото URL · `R` Ціна 1–3 діб · `S` Ціна 4–12 діб · `T` Ціна 13–29 діб · `U` Ціна 30+ діб · `V` Застава, грн.
- Google-з'єднання: reuse `7641895` ("Test form", той самий Google-акаунт, що й у legacy-каталозі) — не створювати нове.
- Референс робочого `google-sheets:filterRows`/`getSheetContent` мапера — сценарій `5861547` ("Google sheet", інший проєкт команди, але той самий app/connection pattern).

### Механізм tools — розв'язано (2026-09-22)

`RunLocalAIAgent.tools[]` приймає **inline-визначення**, кожне РІВНО з одним модулем:

```json
{
  "tools": [
    {
      "name": "search_catalog",
      "description": "...",
      "flow": [{ "id": 100, "module": "google-sheets:filterRows", "version": 2, "parameters": {...}, "mapper": {...} }]
    }
  ]
}
```

Ключові правила (підтверджено живими помилками платформи, не здогадками):

- **Без обгортки.** НЕ додавати `scenario-service:StartSubscenario`/`ReturnData`/`BasicAggregator` вручну — Make додає їх автоматично. Спроба додати дає: `"tool 'X' of AI Agent module [1] contains N modules... must contain exactly one module"`.
- **Динамічні входи** — просто `{{var.input.ім'я_поля}}` у mapper'і модуля; окремого поля `inputs`/`interface` для inline tool не існує (`must NOT have additional properties`, перевірено).
- **Багатокрокові tools не підтримуються inline.** Платформа прямо каже: "Move the extra modules into a separate scenario and call it as a scenario tool." Формат посилання на "scenario tool" ще НЕ підтверджено — `{"id": N}` і `{"scenarioId": N}` обидва відхилені (`should NOT have additional properties`). Не актуально для search_catalog/pick_random_cars (обидва вклались в 1 модуль), але знадобиться для майбутніх багатокрокових tools (напр. `submit_lead` з валідацією + записом + сповіщенням).
- `google-sheets:filterRows` фільтр: `"filter": [[{"a": "<колонка, напр. O>", "o": "<оператор>", "b": "<значення>"}]]` (зовнішній масив = OR, внутрішній = AND). Повний перелік операторів (з `validate_module_configuration`): `exist, notexist, text:equal(:ci), text:notequal(:ci), text:contain(:ci), text:notcontain(:ci), text:startwith(:ci), text:notstartwith(:ci), text:endwith(:ci), text:notendwith(:ci), text:pattern(:ci), text:notpattern(:ci), number:*, date:*, time:*, semver:*, array:*, boolean:equal, boolean:notequal`. Для пошуку по тегах використано `text:contain:ci`.
- Побічний продукт розвідки: 2 "осиротілі" standalone Tools через `tools_create` (id `7549633` search_catalog, `7549642` pick_random_cars) — НЕ використовуються (inline-версії їх замінили), можна видалити вручну в Make UI. Діагностичний Tool `7549222` — так само.

### Реалізовано (2026-09-22)

- [x] `search_catalog` (`google-sheets:filterRows`, тег з колонки O, статус з колонки K = "актив") — inline tool на сценарії 7506207. Живий тест `search_tag="minivan"` → 16 коректних авто.
- [x] `pick_random_cars` (`code:ExecuteCode`, Fisher–Yates, `items`/`count`/`exclude`) — inline tool. **Увага, 2026-10-22:** цей шафл був no-op від дня написання — `Math.random()` у `code:ExecuteCode` сіюється однаково на кожному виконанні (AGENTS.md п.33). Цей пункт залишено як запис того, що було зроблено тоді; робочий випадковий вибір з’явився лише 22 жовтня (mulberry32 від `Date.now()`, `make/modules/search_catalog_pick.js`). Живий тест → 3 випадкові унікальні авто. **Нюанс:** `picked[]` містить JSON-рядки, не об'єкти (Code-модуль серіалізує масив без явної схеми) — LLM зазвичай парсить нормально, вдосконалити пізніше за потреби.
- [x] Системний промпт (`prompts/agent/system.md`) оновлено з реальною інструкцією виклику `search_catalog` → `pick_random_cars`, синхронізовано з live.

### Знайдений і виправлений live-баг: hallucinated unavailability (2026-09-22)

Перший ручний тест ("Мені потрібен позашляховик" → бот лише перепитав період+місто, без пошуку; потім "потрібен мінівен на 7 місць" → бот відповів "На жаль, наразі немає доступних мінівенів", хоча в каталозі 16 активних мінівенів, кілька з тегом `7seats`/`7місць`) відтворив саме той клас бага, заради якого затівався весь перепис (легасі-аудит: hallucinated non-availability).

Діагностика: `executions_list` показав 7 операцій на цьому виконанні (5 базових + 2 — тобто `search_catalog`/`pick_random_cars` РЕАЛЬНО викликались), а прямий повторний виклик каталогу тим самим фільтром (`search_tag="minivan"`) через "осиротілий" standalone Tool `7549633` підтвердив 16 живих збігів — отже дані/платформа в порядку. `executions_get-detail` для цього сценарію (на відміну від standalone Tool) не віддає per-module I/O через доступний MCP (повертає лише `{"status":"SUCCESS"}`) — точний аргумент, який модель передала в `search_tag`, лишився непідтвердженим напряму. Найімовірніша причина: модель зібрала складений рядок на кшталт `"мінівен 7 місць"` замість одного тега `"minivan"` зі словника — `text:contain:ci` на такий рядок нічого не знайде.

Виправлення (системний промпт, `prompts/agent/system.md` + `mapper.systemPrompt` синхронізовано в живому сценарії):
- Правило 6: шукати ОДРАЗУ, як тільки клієнт назвав тип авто, не відкладаючи до з'ясування дати/міста (SUV-запит взагалі не викликав search_catalog).
- Правило 7 (нове): `search_tag` — рівно одне слово зі словника, ніколи не складений рядок з кількістю місць/датою/містом; кількість місць перевіряти постфактум у полі C результатів.
- Правило 9 (нове): якщо перший тег дав 0 результатів — спробувати ще один ширший/суміжний тег, перш ніж чесно казати "немає".
- Правило 2 уточнено: одне конкретне уточнення за раз, не два в одному реченні (SUV-відповідь питала і період, і місто одночасно).

**Потрібен повторний ручний тест** тим самим запитом ("потрібен мінівен на 7 місць"), щоб підтвердити фікс.

### Другий знайдений live-баг того самого тесту: RateLimitError через занадто великий tool output (2026-09-22)

Власник надіслав скріншот Make Reasoning-панелі для повторного тесту (той самий запит). Вона показала справжню причину: `search_catalog` (Google Sheets - Search Rows) повернув **~57.8k з 128k токенів в одному tool-виклику** ("Large output — ~45% of context"), і після наступного кроку агент впав з **`RateLimitError`**. Причина не в тезі пошуку (як я спершу припустив), а в тому, що `google-sheets:filterRows` повертає ПОВНІ сирі рядки (всі 22 колонки, включно з величезними текстовими полями колонок M/N/O — джерело/синоніми/теги, по кілька сотень символів кожна) для КОЖНОГО збігу (16 рядків для "minivan"). Ця сира відповідь потрапляє в контекст агента ще ДО того, як модель встигає її обрізати для `pick_random_cars` — тобто обрізання на рівні промпту (правило 8) не рятує, бо роздуття відбувається на самому виклику `search_catalog`.

**Швидке пом'якшення (задеплоєно):** `limit` у `search_catalog` знижено з `500` до `8` — обмежує максимальну кількість сирих рядків, які потрапляють у контекст, незалежно від популярності тега.

**Належне рішення (знайдено, ще НЕ реалізовано):** `google-sheets:filterRows` не підтримує вибір колонок (перевірено через `app-module_get` — єдині параметри: `__IMTCONN__`, `valueRenderOption`, `dateTimeRenderOption`, `limit`; жодного "columns"/"fields"). Отже обрізати треба ДРУГИМ модулем (`code:ExecuteCode`), а це знову впирається в правило "рівно один модуль на inline tool". Розв'язання знайдено: модуль **`scenario-service:RunScenario`** ("Run a Scenario") — офіційно позначений `usage: "tool"` в `app-modules_list` (`{"name":"RunScenario","label":"Run a Scenario"}`), тобто саме те, на що натякала платформа фразою "call it as a scenario tool". Параметри модуля: `parameters.scenario` (обраний сценарій; має декларований Input Interface — Make динамічно підтягує його поля через `rpc://GetInputInterface` і виставляє їх як mappable `expect`-поля), `parameters.retryPolicy` (retries/delay), вивід — `executionId` (плюс, ймовірно, вихідні поля декларованого Output Interface цільового сценарію — не перевірено наживо).

**Статус (2026-09-23): ✅ scenario tool підключено вручну через Make UI та синхронізовано локально.**

Зроблено:
1. Створено окремий повноцінний Scenario `7550090` ("[DEV] search_catalog (trimmed)"): `scenario-service:StartSubscenario` (Input Interface `search_tag`) → `google-sheets:filterRows` (той самий фільтр тег+статус, `limit: 30`) → `builtin:BasicAggregator` з РУЧНИМ мапером окремих полів (НЕ ціла бандла) → `scenario-service:ReturnData`. Ключове відкриття: `builtin:BasicAggregator`'s mapper можна заповнити конкретними полями замість `{"bundle": "{{`2`}}"}` (весь рядок) — напр. `{"name": "{{2.`0`}}", "row_number": "{{2.__ROW_NUMBER__}}", "price": "{{2.`5`}}", "seats": "{{2.`2`}}", "car_class": "{{2.`1`}}"}` (номер модуля і номер колонки в бектіках). Це прибирає величезні колонки M/N/O (джерело/синоніми/теги) з виводу.
2. Живий тест (`scenarios_run`, `search_tag="minivan"`) підтвердив: 16 авто, кожне лише `{name, price, seats, car_class, row_number}` — на порядки менше за сирі 22-колонкові рядки.
3. Спроба підключити це через `scenario-service:RunScenario` (єдиний модуль, `parameters.scenario`) провалилась ДВІЧІ з різних API-шляхів з тією самою першопричиною: `validate_module_configuration` → `Failed to resolve remote resource rpc://GetScenarios... Module common data are not properly configured`; окрема спроба `scenarios_create` мінімального тестового сценарію з одним модулем `scenario-service:RunScenario` (навіть без мапера, лише `parameters.scenario`) → `MakeApiError: Internal Server Error` (двічі, з різною конфігурацією мапера). Модуль також позначений `"public": false` в `app-module_get`. Висновок: цей модуль, схоже, вимагає провіжн, який робить лише Design-редактор Make (в UI), і недоступний через API створення/валідації в цьому середовищі. Далі гадати проти живих ресурсів не варто (за правилом сесії — не експериментувати наосліп проти live).

**Фінальна UI-конфігурація:** tool має точну назву `search_catalog`, модуль `scenario-service:CallSubscenario` (UI: `Scenarios → Call a scenario`), `parameters.scenario = "SCN_7550090"`, `shouldWaitForExecutionEnd = true`, automatic tool name/description вимкнено. Старий inline `google-sheets:filterRows` tool видалено, дублів немає.

Живий Telegram-тест 2026-09-23 підтвердив: `search_catalog` отримав `data_search_tag = "minivan"` і повернув обрізаний `tool_output.array` з реальними авто, включно з 7-місними. Виявлений наступний окремий баг: `pick_random_cars` був викликаний з `{}`. System prompt і опис picker-а виправлено: агент повинен передавати явний непорожній `items = search_catalog.tool_output.array` після фільтрації, `count = 3`, `exclude = []`.

**Виправлення попереднього висновку:** `scenario-service:RunScenario` дійсно заблокований через API (див. вище), АЛЕ `scenario-service:CallSubscenario` — окремий, робочий модуль з тим самим призначенням ("виклик сценарію як tool"), і він НЕ має того самого бар'єру. Ключові деталі формату (бо це знадобиться знову): `parameters.scenario` — рядок з префіксом `"SCN_<id>"` (не голе число і не `{"id":...}`!), `parameters.shouldWaitForExecutionEnd: true`, `mapper: {}` (порожній — вхідні поля декларованого Input Interface цільового сценарію, схоже, підхоплюються автоматично без явного мапінгу в блюпринті — емпірично підтверджено робочим, механізм до кінця не досліджено). На рівні tool (сестринське поле до `name`/`description`/`flow`) додається `"options": {"useScenarioNameAndDescription": false}`. Ця конфігурація ставилась через Make MCP API (`scenarios_update`), НЕ вручну через UI — отже сам механізм API-доступний, просто назва модуля була вгадана неправильно спочатку.

Ця сама механіка (`scenario-service:CallSubscenario` + trimmed sub-scenario) знадобиться пізніше для `submit_lead` (Етап 5) — і має бути так само доступна через API.

### Кнопки вибору авто — спроба ВІДКОЧЕНА через регресію (2026-09-23)

Спроба реалізувати `choice_1..3`/`other_options` (принцип з legacy: детерміністичний код будує і текст, і кнопки з одного масиву) зламала бота одразу після деплою:

- **Симптом 1:** пошук перестав знаходити авто взагалі — той самий запит ("потрібен мінівен на 7 місць"), надісланий 4 рази поспіль, і різні інші запити ("позашляховик", "гелентваген") — усі отримали "немає доступних", хоча каталог не змінювався.
- **Симптом 2:** різкий сплеск витрати токенів в OpenAI dashboard — 681.6k input токенів за ~22 виклики (в середньому ~31k/виклик), майже впритул до ліміту токенів/хвилину, реальні гроші згоряли.

**Ймовірна причина (не підтверджена на 100%, але дуже правдоподібна):** зміна вносилась через повну ручну реконструкцію всього blueprint (а не точковий патч), і при цьому були випадково загублені службові метадані на двох модулях:
- `search_catalog` (`scenario-service:CallSubscenario`, id `201`): втрачено `metadata.interface` (декларація `tool_output` як `dynamicCollection`), `metadata.parameters`, `metadata.setupValidation`.
- Агент (`ai-local-agent:RunLocalAIAgent`, id `1`): втрачено весь блок `metadata.expect`/`restore`/`parameters`/`setupValidation` (зокрема `restore.parameters.makeConnectionId.data.scoped/connection` — підказка резолвингу з'єднання).

Гіпотеза (на момент інциденту): ці блоки — не просто UI-підказки для дизайнера, а функціонально впливають на те, як Make резолвить вивід `CallSubscenario` та/або яку саме модель/з'єднання фактично використовує агент.

**Дія:** сценарій одразу деактивовано (`scenarios_deactivate`), потім повністю відкочено до точного попереднього робочого стану (усі поля, включно з métadata-блоками вище, відновлено 1-в-1 з останнього підтвердженого робочого фетчу) і реактивовано. Кнопки/модуль `id 20`/`replyMarkup`/новий код `pick_random_cars` — прибрані повністю. `prompts/agent/system.md` і `config/agent_config.json` теж відкочені.

**⚠️ Спростовано годину потому:** після повного відкату проблема з витратою токенів НЕ зникла (власник підтвердив на свіжому, непоширеному Telegram-акаунті — пошук працював коректно, але й далі дорого; за годину сумарно 1 114 021 input-токенів на `gpt-4o-mini`, підтверджено — не інша/дорожча модель). Отже метадані, найімовірніше, були ні до чого — **справжня причина інша, див. розділ нижче.** Урок про обережні точкові патчі (не переписувати вручну важкі `metadata`-блоки) лишається валідним і зафіксований в AGENTS.md п.9, навіть якщо в ЦЬОМУ конкретному випадку він не був справжньою причиною.

### Справжня причина дорожнечі й об'єднання tools в один виклик (2026-09-23)

**Причина:** Make AI Agent з tools робить 2–3 ПОСЛІДОВНИХ виклики OpenAI на ОДНЕ повідомлення клієнта (думає → викликає `search_catalog` → думає → викликає `pick_random_cars` → думає → формує відповідь) — кожен виклик пересилає системний промпт і всю історію заново. Це архітектурний компроміс самої платформи (legacy-бот робив 1 виклик на повідомлення), а НЕ баг. Додатково: `/reset` ніколи не скидав пам'ять агента (`threadId = chat.id` назавжди; сама команда — окрема гілка роутера, що взагалі не викликає агента) — довгі тестові сесії в одному чаті необмежено накопичували історію.

**Рішення (реалізовано):** об'єднано `search_catalog` + `pick_random_cars` в ОДИН tool — сервер сам фільтрує (`search_tag` + новий `min_seats`), виключає (`exclude`) і випадково обирає (`count`, за замовчуванням 3) за один прохід. Скорочує послідовні LLM-виклики на успішний пошук з 3 до 2.

Реалізація (обережно — точковий патч, а не повна реконструкція):
- Змінено ЛИШЕ малий ізольований сценарій `7550090` (без важких agent-metadata): додано `code:ExecuteCode` (id `5`) між `BasicAggregator`(3) і `ReturnData`(4) — Fisher-Yates pick + фільтр `min_seats` (парсить перше число з `seats`, працює для "7", "7+1" тощо) + `exclude`. Розширено `Input Interface`: `search_tag` (як раніше) + `min_seats`/`count`/`exclude` (нові, опційні).
- Перевірено `scenarios_run` (нульова вартість, без OpenAI) — перший тест виявив реальний баг: `exclude` не спрацьовував (порівняння чисел і, можливо, рядків без нормалізації типів у `Set.has()`); виправлено через `String()`-нормалізацію ключів з обох боків; повторний тест підтвердив коректність.
- У головному сценарії `7506207` прибрано tool `pick_random_cars` з `tools[]`, оновлено опис `search_catalog` і `systemPrompt`; метадані `search_catalog`(`CallSubscenario`, id 201) і агента(id 1) НЕ чіпались — скопійовані 1-в-1 зі свіжого фетчу (за правилом AGENTS.md п.9).
- Локально: `make/DEV/DEV_Luxservice_AI_Agent.blueprint.json` + НОВИЙ `make/DEV/DEV_search_catalog_trimmed.blueprint.json` (сценарій 7550090 вперше збережено як окремий файл, доданий у канонічні шляхи AGENTS.md). Системний промпт також скорочено (менше правил → менше токенів на кожен виклик, побічна користь).

**Відкриті ризики, ще не вирішені:**
- `/reset` досі не скидає пам'ять агента — властиве рішення: ротація `threadId` через невеликий лічильник на chat_id у Data Store (не збудовано, власник поки не просив).
- Кнопки вибору авто лишаються нереалізованими.
- Загальна вартість/швидкість архітектури Make AI Agent з tools структурно вища за legacy-бота — вартий подальшого моніторингу під реальним (не тестовим) навантаженням.

### Реальний `/reset` — реалізовано (2026-09-23)

`/reset` раніше лише надсилав канонічний текст і НЕ чіпав пам'ять агента (`threadId = chat.id` назавжди, /reset — окрема гілка роутера, що взагалі не викликає агента). Виправлено ротацією `threadId` через новий невеликий Data Store:

- Створено Data Structure `596025` + Data Store `195309` ("DEV Luxservice AI Agent — Chat Reset Epoch"), схема: `{epoch: text}`, ключ запису = `chat_id`.
- На гілці `/reset` (route 2) додано `datastore:AddRecord` (id `31`, `overwrite: true`) ПЕРЕД `SendReplyMessage`(16) — пише `epoch = {{now}}` для цього `chat_id`.
- На гілці агента (route 3) додано `datastore:GetRecord` (id `30`, `returnWrapped: false`) ПЕРЕД `RunLocalAIAgent`(1) — читає поточний `epoch` для `chat_id`.
- `threadId` агента змінено з `{{chat_id}}` на `{{chat_id}}-{{ifempty(30.epoch; "0")}}` — тобто натискання `/reset` змінює сам `threadId`, і Make/OpenAI починає для нього СПРАВЖНІЙ новий тред без старої історії, замість того самого треду назавжди.

**Перевірено безпечно перед деплоєм** (без жодного live-ефекту на головний сценарій): `datastore:GetRecord` з `returnWrapped:false` повертає поля НАПРЯМУ (`{{X.epoch}}`, без обгортки `data`), і повертає `null` (не помилку) якщо ключа ще не існує — підтверджено через одноразовий тестовий сценарій (створено, протестовано, видалено) з `scenarios_run`, нуль вартості (без OpenAI). `overwrite: true` для `AddRecord` теж підтверджено як реальне поле через `validate_module_configuration` (не мовчки ігнороване).

Деплоєно через `scenarios_update` (точковий патч — додано лише 2 нові модулі й один рядок `threadId`; метадані `search_catalog`/агента не чіпались взагалі). `isinvalid:false`, `isActive:true`.

**Definition of Done:** клієнт, що написав `/reset`, а потім задав нове питання, отримує відповідь БЕЗ впливу попередньої (до-reset) розмови — потрібен ручний тест у Telegram для остаточного підтвердження.

### Два інциденти одразу після впровадження /reset (2026-09-23)

**Інцидент 1 — повний down бота (`BlueprintValidationError`).** Поле `exclude` в Input Interface сценарію `7550090` (доданe разом з об'єднанням tools) було оголошено як голий `"type": "array"` без `"spec"` (опис типу елементів). Це пройшло власну валідацію `scenarios_update` (`isinvalid:false` в момент пушу), але зламало прив'язку `scenario-service:CallSubscenario` в ГОЛОВНОМУ сценарії в момент реальної ініціалізації виконання — бот перестав обробляти навіть `/start`, головний сценарій сам себе деактивував. Виправлення: додано `"spec": {"type": "number"}` до `exclude` в `7550090` (і `StartSubscenario`, і top-level `interface.input`) — точковий патч лише підсценарію. Перевірено безкоштовно через `scenarios_run`, реактивовано головний сценарій без жодної іншої правки. Див. AGENTS.md п.11.

**Інцидент 2 — DataError одразу після виправлення інциденту 1.** Реальний баг у роутері `/reset`, що існував ще з моменту впровадження epoch-based `/reset` (не пов'язаний з інцидентом 1): модуль `31` (запис нового `epoch`, route 2) не мав власного фільтра `is /reset` — фільтр стояв лише на наступному модулі `16`. Тому модуль `31` виконувався на КОЖНЕ повідомлення, а не лише на `/reset`, і конфліктував (лок на записі) з паралельним читанням `epoch` в route 3 (`GetRecord`, модуль 30) для того самого `chat_id`. Виправлення: фільтр `is /reset` перенесено з модуля 16 на модуль 31 — точковий патч (`make/DEV/backups/DEV_Luxservice_AI_Agent.pre-reset-filter-fix-2026-09-23.blueprint.json`).

Після цього патчу сценарій одразу падав знову (`Duplicate key error`, кожні ~50с, самодеактивація щоразу) — виявилось, що оригінальне повідомлення застрягло як ОДИН елемент у черзі вебхука (`hook-incomings_list`/`hookId 3767581`, `queue: 1`). Make Data Store-записи НЕ відкочуються транзакційно при падінні виконання (попри видиму фазу "Rollback" в UI) — дедуп-запис для застряглого update_id вже був закомічений з першої невдалої спроби, тож кожен повторний прогін того самого payload бив у "duplicate key". Виправлення: `hook-incomings_delete` з конкретним `id` застряглого елемента (не `all`), потім реактивація. Результат: `isinvalid:false`, `isActive:true`, черга порожня. Див. AGENTS.md п.12–13.

### Залишилось

- [x] **Ручний тест `/reset` у Telegram**: підтверджено 2026-09-23 і живим тестом, і regression-набором (`tests/fixtures/dialogue_regression_cases.md`, кейс 3) — нова розмова після `/reset` не згадує попередню.
- [x] **Кнопки вибору авто — зроблено 2026-10-01** (модуль `20` `code:ExecuteCode` у `7506207` і в харнесі `7560795`, код — `make/modules/telegram_reply_formatter.js`). Реалізація НЕ така, як планувалось: кнопки будуються не з `tool_output` (він недосяжний із головного потоку — інструменти виконуються всередині агентського циклу) і не з поля `buttons`, яке заповнює модель (перший же прогін харнеса показав, що модель правило ігнорує — як у AGENTS.md п.22). Замість цього код детерміновано парсить рядки «N. Назва — ціна, X місць» із самого `reply_text`, додає кнопку «Інші варіанти» мовою клієнта і віддає готовий `inline_keyboard` у `replyMarkup` модуля 13. `callback_data` — назва авто дослівно або літерал `other_options`, тож натискання приходить агенту як звичайне повідомлення. Правило 20 промпту тепер лише забороняє моделі заповнювати `buttons` і описує реакцію на `other_options` (пошук з `exclude`).
- [ ] Порівняти вибірку з `tests/fixtures/car_candidates.txt` на детермінізм і рівномірність розподілу (без повторів у межах однієї сесії).
- [ ] `GetCarDetails` — окремий tool або розширення `search_catalog` з повними полями (ціна за терміни, застава, фото, `car_url`).

**Definition of Done:** підбір авто випадковий і без дублів, кнопки відповідають тексту, `GetCarDetails` не вигадує характеристики поза таблицею.

**Рішення власника (2026-09-23):** перед Етапом 4 — пауза, дати боту попрацювати "живим" кілька днів під реальне тестування, а не одразу нарощувати нову функціональність. Нові репорти від власника — спершу відтворити через `[DEV] Dialogue Regression Harness` (`7560795`) як новий кейс у `tests/fixtures/dialogue_regression_cases.md`, потім фіксити, потім прогнати ВЕСЬ набір перед повторним деплоєм (AGENTS.md п.14).

---

## Етап 4 — Стан діалогу та розрахунок вартості

**Архітектурна зміна (2026-09-25):** `get_dialog_state`/`save_dialog_state` НЕ будуємо як LLM-інструменти — кожен виклик tool коштує окремого раунду до LLM (правило 10 AGENTS.md), а тут це чиста детермінована логіка. Замість цього стан читається/пишеться прямо в головному сценарії, за тим самим шаблоном, що вже працює для `chat_reset_epoch` (модулі 30/31): `datastore:GetRecord` ПЕРЕД агентом → значення йдуть у `systemPrompt` службовим рядком → агент заповнює нові/змінені поля в `outputSchema` (`state_car_name`, `state_rental_date`, `state_rental_duration`, `state_phone`, лише коли клієнт щойно назвав/змінив) → код зливає з попереднім записом (порожнє поле = не чіпати) → `datastore:AddRecord(overwrite)` ПІСЛЯ агента. Нуль додаткових LLM-раундів. Reuse Data Store `129363`/`437182` (owner decision 2026-09-22) — поля `car_name`, `rental_date`, `rental_duration`, `client_phone`, `language` вже є в структурі; `lead_status`/`lead_sent`/`lead_id` не чіпаємо тут, вони належать `submit_lead` (Етап 5). GetRentalTerms не потрібен окремо — це вже `faq_lookup` (Етап 6).

- [x] Стан діалогу (car/rental_date/rental_duration/phone/language) — детермінована злиття-логіка в головному сценарії й harness, без окремих tools. Розгорнуто 2026-09-25.
- [x] `calculate_rental_quote` — сценарій `7620253`, живий 2026-09-25. `google-sheets:getSheetContent` бере повний рядок авто за `row_number` → `builtin:BasicAggregator` → `code:ExecuteCode` з інлайнованими `rental_calculator.js` + `period_parser.js` (портовано з legacy verbatim, локально — `make/modules/calculate_rental_quote_code.js`). Агент передає `car_row_number` (з попереднього `search_catalog`), `rental_date` або `rental_duration`, `language`; показує `tool_output.quote_text` клієнту дослівно (правило 16 промпту), сам ніколи не рахує. Перевірено: 3 прямі прогони сабсценарію (розрахунок, no_period, невірний row_number) + 4 прогони через harness з LLM (розрахунок Kia Sportage на 5 діб, запит без періоду, 2 регресійні кейси) — усі коректні.
  - Урок (AGENTS.md п.19): `code:ExecuteCode`'s вивід живе під `result` (`{{X.result.field}}`, не `{{X.field}}`) — обидві помилки мовчки давали `null` при `status: SUCCESS`, знайдено лише прямим прогоном, не через `validate_module_configuration`.

**Definition of Done — ✅ закрито 2026-09-25.** Повторний запит того самого клієнта коректно бачить раніше збережені дані; ціна завжди походить з `calculate_rental_quote`, ніколи з тексту моделі.

---

## Етап 5 — Заявка, handoff, підтвердження

- [x] `UpdateLead`/`submit_lead` (сценарій `7674433`, живий 2026-09-29) — правило 17 промпту. Пише/дедуплікує заявку в **новій окремій** Google-таблиці «Leads LuxServis DEV» (`1WJckJbJfKYwxlN4EnfZ3jKNCqqmfoIqvOeaeGw_FuDk`, вкладка «Untitled») — НЕ бойова legacy-таблиця `Leads` (`1ZR7gpVratdOUFli1dWQ-DCPojTbS-FCLljQG0QJMiLo`), яку не чіпаємо. Ідемпотентність: ключ `lead_key = chat_id|car_name|period`, перевірка через `filterRows` + код (не router по `array.length`, а явна перевірка `row_number != null` — див. урок нижче). Обов'язкові поля (`client_phone`, `car_name`, `period`) валідуються ВСЕРЕДИНІ інструменту: `status="invalid"` + `tool_output.missing_fields`, а не помилка виконання чи Interface-блокування.
  - Новий урок платформи (AGENTS.md п.20): `builtin:BasicAggregator` з 0 бандлів на вході все одно віддає масив довжиною 1 з `null`-полями, а НЕ порожній масив — наївна перевірка `(existing||[])[0] || null` хибно трактує "0 збігів" як "збіг є". Виявлено прямим прогоном (перший тест на новому `chat_id` одразу дав `status:"exists"` замість `"new"`), виправлено перевіркою конкретного поля (`row_number != null`), яке гарантовано `null` лише за відсутності реального рядка.
  - Друга дрібниця: `addRow` з `valueInputOption: "USER_ENTERED"` обрізає провідний `+` у номері телефону (Google Sheets інтерпретує як число) — виправлено на `"RAW"`.
  - Перевірено: 5 прямих прогонів сабсценарію (невалідний, невалідний після інтерфейсу, створення, ідемпотентний повтор, перевірка після фіксу RAW) + 3 прогони через harness з LLM (повний сценарій авто→підтвердження→`submit_lead` створив рядок, повторне підтвердження в тому ж треді — без дубля, регресія `search_catalog` не зламана). Деталі й кейси — `tests/fixtures/dialogue_regression_cases.md`.
- [x] `HandoffToManager` → інструмент `request_manager` (розгорнуто в `7506207` 2026-09-25, живий тест власника ✅ того ж дня). Єдине джерело правди — явний виклик інструмента, а не LLM-прапорець `handoff_to_manager` (той нестабільний). Сценарій `[DEV] handoff_to_manager` = `7614599`: `getChat(chat_id)` → код `make/modules/handoff_message.js` → повідомлення в групу `manager_group_chat_id` → `sent yes|no`. Обсяг повідомлення (останні повідомлення клієнта так/ні + ліміт символів) — два поля в сценарії, без правки промпту. FAQ-guidance `guide_complaint_01`/`guide_human_request_01` → «виклич request_manager». Allow-list менеджерів — не робили. Деталі й хронологія: `context/Handoff_Design.md`.
  - **Відхилення від DoD нижче (рішення власника 2026-09-25):** після передачі бот НЕ зупиняється — продовжує відповідати на прості питання; менеджер пише клієнту напряму.
  - Урок: фіксований `mapper` у `CallSubscenario` агента Make ігнорує → `chat_id` йде службовим рядком промпту + перевірка `getChat` (AGENTS.md п.18).
  - Harness: H1, H2a–c, H3 ✅ (`tests/fixtures/dialogue_regression_cases.md`).
- [x] `ConfirmBooking` → інструмент `confirm_booking` (сценарій `7675311`, живий 2026-09-29) — правило 18 промпту. Спрацьовує ЛИШЕ після явної фрази підтвердження (розділ 6.6) для авто+періоду, заявку на які вже зафіксовано `submit_lead`; до виклику статус не вищий за «заявку зафіксовано» (`lead_status="new"`). Шукає рядок за тим самим `lead_key = chat_id|car_name|period`, що й `submit_lead` (та сама перевірка `row_number != null`, AGENTS.md п.20), і за збігом робить ЧАСТКОВЕ оновлення рядка (`google-sheets:updateRow`, лише колонки `lead_status`+`updated_at`, решта не чіпається) на `lead_status="booked"`. Повертає `created|already_booked|no_lead`. Якщо клієнт вперше називає авто+період+телефон і одразу підтверджує в тому самому повідомленні — модель викликає `submit_lead`, а потім `confirm_booking` в межах однієї відповіді (підтверджено живим тестом).
  - Перевірено: 4 прямі прогони сабсценарію (`no_lead` на порожньому ключі, створення тестового ліда через `submit_lead`, `confirm_booking` → `booked`, повторний виклик → `already_booked`) + 2 прогони через harness з LLM (повний сценарій авто→підтвердження в одному повідомленні → `submit_lead`+`confirm_booking` в одну відповідь, `booking_confirmed=true`, у таблиці `lead_status=booked`; регресія `search_catalog` не зламана).
- [x] `ResetSession` — правило 19 промпту, нове поле схеми `reset_session` (boolean). Повне очищення: (а) явна фраза клієнта («нова заявка», «почнімо спочатку» тощо) → агент ставить `reset_session=true` → модуль 53 (Persist dialogue state) пише всі 5 полів стану ПОРОЖНІМИ замість `ifempty`-мерджу; (б) реальна команда `/reset` (гілка роутера) — ДОДАНО новий модуль 57 (`datastore:AddRecord`, overwrite, порожні значення) одразу після модуля 31 (ротація epoch), тож `/reset` тепер очищує і OpenAI-тред, і структурований стан (раніше очищувався лише тред). Часткове очищення (зміна лише обраного авто, збереження дати/телефону) — вже безкоштовно забезпечувалось правилом 15 (merge-логіка `ifempty` замінює лише `state_car_name`), окремого коду не знадобилось.
  - Перевірено через harness технікою «новий тред, той самий `chat_key`» (як і для стану діалогу раніше): (1) у треді з існуючим станом надіслано «Нова заявка, почнімо спочатку» → `reset_session=true`; (2) у НОВОМУ треді з тим самим `chat_key` запитано «яке авто я обирав раніше?» → бот чесно відповів, що не має такої інформації — підтверджує, що структурований стан справді очистився, а не лише пам'ять розмови. Гілку `/reset` (модуль 57 в живому `7506207`) окремим live-тестом через реальний Telegram НЕ перевіряв (той самий безпечний патерн `datastore:AddRecord overwrite` з `onerror:Resume`, що вже працює для модуля 31) — рекомендую власнику перевірити командою `/reset` у Telegram.

**Definition of Done — ✅ закрито 2026-09-29.** Дубль ліда неможливий при повторному Telegram-апдейті (ідемпотентність `submit_lead`); передача менеджеру відбувається один раз (`request_manager`, не зупиняє діалог — рішення власника); бронювання переходить у статус `booked` лише через явне підтвердження (`confirm_booking`); `/reset` і «нова заявка» повністю очищують стан діалогу.

---

## Етап 6 — FAQ/RAG і регресійне порівняння з legacy

Повний дизайн: `context/Knowledge_Layer_Design.md` (2026-09-24).

**Статус 2026-09-24:** `faq_lookup` (LLM-зіставлення, `7583978`) розгорнуто в живому `7506207` разом з `answer_ru` і детермінованим визначенням мови; бекап — `make/DEV/backups/DEV_Luxservice_AI_Agent.pre-faq-lookup-2026-09-24.blueprint.json`. Журнал `Unanswered` — працює з 2026-09-25 (логування в `faq_lookup`). `deposit` у `search_catalog` + правило застави — працює з 2026-09-25. Стабільний handoff — інструмент `request_manager` (Етап 5), розгорнуто 2026-09-25.

**Рішення власника (2026-09-24):** цей етап виконується **першим після паузи** на живе тестування, раніше за Етапи 4–5; FAQ-таблиця — **нова окрема** (не legacy); тексти FAQ і перегляд `Unanswered` затверджує власник.

**Архітектурна зміна (2026-09-24, дизайн §3.4):** vector search (OpenAI file_search) відхилено — оцінки нестабільні між прогонами, офтопік-питання оцінювались нарівні з релевантними, погана повнота на перефразуваннях. Замінено на малу LLM (`gpt-4o-mini`, temperature 0) як зіставлювач: вона повертає лише `id` рядка FAQ, текст відповіді завжди йде дослівно з таблиці. Тому пункти нижче про vector store, `FAQ Sync`, пороги `exact/hint/none` і `answer_source` — **не робимо**, вони належали відхиленому підходу.

- [x] FAQ-таблиця з колонками `id | type (answer/guidance) | question | aliases | answer | action | topic | active | updated_at | file_id | answer_ru`; стартовий вміст — legacy FAQ + виправлення зі звіту 2026-09-17. Створено окрему таблицю «FAQ LuxServis DEV» (`1qe4SNdS0F4Ireb6Bth8xij9NVYxvyK41PAFXNBTbbeI`, та сама папка Drive і власник, що й каталог), 32 рядки з seed — `knowledge/faq_seed.csv`, затверджено власником 2026-09-24. ID — у `config/agent_config.json` (`faq`).
- [x] (2026-09-25, живий) Додати `deposit` (колонка V, індекс `21`) у вивід `search_catalog` (`7550090`, агрегатор id 3) — для правила застави (дизайн §6 п.5).
- [x] `[DEV] faq_lookup` (scenario tool через `CallSubscenario`, `7583978`): `filterRows` активних рядків → `gpt-4o-mini` повертає ids → код бере `answer`/`answer_ru` дослівно з таблиці → `ReturnData` з `match: found/none`. Живий з 2026-09-24.
- [x] Записи `type: guidance` (скарга, живий менеджер, знижка, довгострокова оренда) — замість intent-модулів промпту; з 2026-09-25 також викликають `request_manager` (Етап 5), не лише `handoff_to_manager`-прапорець.
- [x] Детермінований запис `unknown` у вкладку `Unanswered` (`onerror: Ignore`) — живий з 2026-09-25.
- [x] Промпт: правило «офіційні факти компанії — тільки з `faq_lookup`» (18.1) + поведінка для `found`/`none`/`guidance`/`action` (дизайн §6, правила 11–13 промпту).
- [x] FAQ-кейси в `tests/fixtures/dialogue_regression_cases.md` (F1–F4) і `faq_lookup` у дзеркальному harness `7560795`.
- [x] Regression-тест мови відповіді (18.3): uk/ru запит → відповідь тією ж мовою — формула визначення мови в `systemPrompt` + `answer_ru`, перевірено кейсом 7 і F2. **Відкладено власником:** зміна мови посеред розмови (історія діалогу переважує формулу) — див. §3.6 дизайну.
- [ ] `tests/fixtures/rag_evaluation_cases.json` (50 кейсів legacy, 48% strict baseline) — **не актуально**: набір писався під vector-search підхід (оцінка score/exact/hint), новий matcher повертає лише found/none. Якщо знадобиться формальний pass-rate, переписати кейси під found/none перед прогоном.
- [ ] Щотижневий цикл `Unanswered` → нові рядки FAQ → регресія — процес на майбутнє, почати коли з'явиться перший реальний потік питань від живих клієнтів.

**Definition of Done — ✅ закрито 2026-09-25** (крім двох пунктів вище, свідомо відкладених): FAQ, guidance-логіка, мова відповіді і handoff живі та перевірені (harness + Telegram); невідомі питання потрапляють у `Unanswered`, а не в здогадки моделі.

---

## Хотфікс 2026-10-01 — 6 дефектів із живого тестування власником + оптимізація довжини відповідей

Власник прогнав живий бот (`@LuxserviceNew_bot`) і дав 6 зауважень зі скріншотами плюс наскрізну вимогу: «Загалом дуже довгі відповіді. Це ДУЖЕ ВАЖЛИВО». Усі закриті.

| # | Симптом | Справжня причина | Що зроблено |
|---|---|---|---|
| 1 | Нема сповіщення менеджерам; заявка «пройшла» без підтвердження | Сповіщень просто не існувало; модель сама оголошувала бронювання підтвердженим | Модуль 9 (`telegram:SendReplyMessage`, `onerror: Resume`) у `submit_lead` (7674433) і `confirm_booking` (7675311) + детермінований захист (див. №2) |
| 2 | «Не можу приймати підтвердження у форматі, який ви надали» | Модель ішла гілкою `already_booked`/відмови й переказувала службову фразу | Переписано формулювання статусів, заборонено службові слова в промпті |
| 3 | Бот пам'ятає стару заявку | Застряглий запис у спільному легасі-сторі `129363` | Новий виділений стор `203486` |
| 4 | `/reset` працює >2 хвилин | Той самий застряглий запис: ~91 с таймаут блокування × 2 модулі | Те саме; AGENTS.md п.21 |
| 5 | «Audi Q7» не знаходиться, хоча є в базі | `search_catalog` фільтрував лише по колонці O (теги); «AUDI Q7» — у колонці A | Фільтр → OR по O (теги) + N (синоніми) + A (назва), де-дуп у коді |
| 6 | Питає дату, хоча просили лише замінити авто | Стан не зберігався (та сама причина, що й №3/№4) + правило 19 перетягувало на себе | Новий стор + правила 3/19 переписані: «я передумав» ≠ reset |

Наскрізна оптимізація довжини: промпт переписано зі стислим блоком `## Стиль (суворо)` (≤400 символів, один рядок на авто `«N. Назва — ціна, X місць»`, без вступів, подяк і «не соромтеся звертатися»). Відповіді скоротились приблизно вчетверо.

Головний архітектурний висновок: правило, яке `gpt-4o-mini` ігнорує після двох переписувань, треба виносити не в слова, а в код. `confirm_booking` отримав обов'язковий вхід `client_confirmation` (останнє повідомлення клієнта дослівно) і перевіряє згоду за whitelist фраз усередині код-модуля, повертаючи новий статус `not_confirmed` без запису в таблицю і без сповіщення менеджерів. Деталі — AGENTS.md п.21–23, прогони — `tests/fixtures/dialogue_regression_cases.md` (кейси 7, 20, 21, 22).

Змінені live-сценарії: `7506207` (агент), `7560795` (харнес), `7550090` (`search_catalog`), `7674433` (`submit_lead`), `7675311` (`confirm_booking`). Нові ресурси: data structure `610329`, data store `203486`. Застряглий легасі-запис (числовий ключ `358285997` у сторі `129363`) нічим більше не читається — власник може видалити його вручну через UI Make, але це не обов'язково.

## Хотфікс 2026-10-01 (друга хвиля) — числові ключі Data Store

Після першої хвилі власник знайшов ще три дефекти: «ауді q7» кирилицею не знаходиться, «гелентваген» не знаходиться попри наявний тег, і `/reset` не стирає пам'ять. Усі три, плюс незрозумілі 95–105 с на хід, виявилися **однією причиною**: у Make запис Data Store із числовим ключем пишеться, але не читається (`GetRecord` повертає порожньо) і не видаляється. Ключем був `{{10.message.chat.id}}`, тобто число.

Наслідок: `GetRecord` епохи завжди повертав null → `threadId` був намертво `chat_id-0` → тред OpenAI не скидався з 24 вересня → кожен хід пересилав тиждень історії (95–105 с і відповідна вартість), а роздутий контекст змушував `gpt-4o-mini` повторювати попередню відмову замість виклику `search_catalog`. Прямі виклики інструмента весь цей час відпрацьовували бездоганно за 260–290 мс.

Виправлення в `7506207`: усі ключі зроблено рядковими (`chat-<chat_id>` для стану, `upd-<update_id>` для дедуплікації); епоха перенесена в той самий запис стану, тож модулі 30 (читання епохи) і 31 (запис епохи) видалені, а `/reset` став одним модулем 57, який одним записом і ротує епоху, і чистить стан; сховище `195309` виведене з обігу. У промпт додано першу «головну заборону»: не казати «не знайшов», не викликавши інструмент у цьому ж ході.

**Важливий методологічний висновок:** харнес `7560795` використовує рядкові ключі (`TEST-…`), тому всі його тести проходили, поки живий бот був зламаний. Харнес перевіряє промпт і інструменти, але не перевіряє роботу зі сховищем у тому вигляді, в якому вона є в продакшені. Деталі й спосіб перевірки — AGENTS.md п.21 (там же виправлено попередній хибний діагноз «застряглий запис»).

**Статус: підтверджено власником 2026-10-01** — живий бот `@LuxserviceNew_bot` перевірено вручну в Telegram після фіксу, нових проблем у спілкуванні не виявлено. Це перше підтвердження власником після обох хвиль хотфіксу; усі 6 дефектів першої хвилі та 3 дефекти другої закриті. Наступні сесії можуть вважати поточний стан `7506207` робочою базовою лінією.

## Кнопки вибору авто + чистий текст — 2026-10-01 (закриває залишок Етапу 3)

Два пункти з розділу «залишки Етапу 3» і «відомих спостережень»: Telegram показував сирі `**…**`, і не було кнопок вибору авто. Обидва закриті ОДНИМ детермінованим модулем `20` (`code:ExecuteCode`) між агентом і `SendReplyMessage`, з `onerror: Resume`.

- Текст: модуль 20 прибирає Markdown (`**`, `*`, `` ` ``, `__`, `#`), бо модуль 13 шле без `parse_mode`. У промпт додано рядок стилю «тільки звичайний текст» — але вирішальним є код, не правило.
- Кнопки: парсяться з рядків авто у `reply_text` (потрібні номер, тире й маркер ціни — щоб нумерований FAQ-відповідь не став кнопками), плюс «Інші варіанти»/«Другие варианты»/«More options» за полем `language`. `callback_data` = назва авто дослівно або `other_options`; обидва варіанти агент читає як звичайне повідомлення (мапер `message` вже брав `callback_query.data` з Етапу 2).
- Деградація: модуль 13 читає `{{ifempty(20.result.text; 1.jsonResponse.reply_text; "…технічна затримка…")}}`, тож падіння форматера дає відповідь без кнопок, а не поломку бота. Порожній `replyMarkup` Telegram приймає — перевірено окремою одноразовою пробою.

Перевірки (3 одноразові сценарії, усі видалені після себе; 4 LLM-прогони харнеса):

- Проба 1 (2 операції, без LLM): реальні повідомлення в Telegram власнику — з кнопками і з `{"inline_keyboard":[]}`; обидва доставлені.
- Проба 2 (1 операція): модуль 20 у Make на справжньому `reply_text` — Markdown прибрано, 3 кнопки побудовано.
- Проба 3 (1 операція): порожній `replyMarkup` не ламає `SendReplyMessage`.
- Харнес: ❌→✅ перший прогін (правило 20 у старій редакції) дав `button_count: 0` — модель поле не заповнила; після переходу на парсинг тексту ✅ 3 авто + «Другие варианты», ✅ кейс 7 (російська), ✅ натискання `other_options` дало три НОВІ авто без повторів.
- Інцидент під час роботи: перший пуш харнеса впав на `BlueprintValidationError` через `{{20.result.text}}` у коментарі JS — Make розв'язує IML і всередині коду. Деталі — AGENTS.md п.24.

**Залишилось перевірити власнику в живому Telegram:** що натискання кнопки реально доходить (чи приймає вебхук `callback_query` — у коді все готово, але доказу з живого апдейту ще немає) і що відповіді виглядають без зірочок.

## Картка авто по натисканню кнопки — 2026-10-01 (живий звіт власника після кнопок)

Власник прогнав кнопки в живому боті й дав три пункти: (1) «Інші варіанти» працює; (2) після списку бот питає дати, а має питати, яке авто підходить; (3) натискання на авто дало «Допомагаю лише з орендою авто LuxServis» замість картки авто.

**Діагностика №3.** Доставка натискань справна — прогін `7506207` о 13:08:21 (кнопка «Інші варіанти») викликав `search_catalog` і дав другий список. Прогін о 13:08:45 (кнопка з назвою авто) НЕ викликав жодного інструмента: модель отримала «Mercedes-Benz GLE» звичайним повідомленням і класифікувала його як офтопік (правило 13). Тобто проблема не в механіці кнопок, а в тому, що інтерпретацію натискання було віддано моделі.

**Рішення (затверджене власником):** натискання кнопки авто взагалі не доходить до LLM.

- `callback_data` кнопки авто = `car:<назва>` (модуль 20, `telegram_reply_formatter.js`).
- Нова гілка роутера в `7506207` (модулі 60 → 61 → 62) з фільтром `text:startwith` `car:`: читає стан → викликає `[DEV] car_details` (`7718021`) → записує обране авто в стан. Жодного виклику OpenAI: відповідь за ~1–2 с замість 7–15 с і без токенів (AGENTS.md п.10).
- Агентська гілка (модулі 50 і 1) отримала третю умову фільтра `text:notstartwith` `car:`, щоб два маршрути не спрацьовували одночасно (AGENTS.md п.12).
- `[DEV] car_details` (`7718021`): `filterRows` по колонці A + статус → агрегатор → код `make/modules/car_details_card.js` → `SendReplyMessage` з URL-кнопками **Фото** (колонка Q) і **Сторінка авто** (колонка P) → `ReturnData`. Картка коротка: назва, місця · коробка, ціна від, застава, питання про дати. Мова береться зі збереженого стану (uk/ru/en).
- Пункт №2 закрито правкою правила 8: після списку бот питає, яке авто підходить, і НЕ питає дати (їх питає картка).

Перевірки: 4 одноразові проби (всі видалені) — Telegram-доставка з кнопками й без, модуль коду в Make, `text:startwith`/`text:notstartwith` в обидва боки, і форма мапера `CallSubscenario` у головному потоці. Остання виявила недокументовану річ: вхідні поля кладуться під ключ `data` (AGENTS.md п.26) — плаский мапер проходить пуш і падає на реальному виконанні. Три реальні картки авто надіслано власнику в Telegram (Mercedes-Benz GLE ×2, Mercedes GLS, Renault Duster).

**Залишилось:** живий тест власника (натиснути кнопку авто в Telegram) і синхронізація промпту в харнес `7560795` — її свідомо відкладено до підтвердження, щоб не платити за зайвий пуш, якщо тест вимагатиме ще правок.

## Розрахунок не на те авто — 2026-10-01 (другий звіт власника після картки)

Власник прогнав повний шлях: список → кнопка Hummer H2 → картка → «на 5 днів». Прийшов коректно оформлений розрахунок **на Mazda CX-5 4х4**. Власник помітив лише формулювання «Потрібен номер телефону для бронювання?» зі знаком питання; підміну авто знайдено при розборі логів.

**Причина — наслідок власної ж попередньої зміни.** Детермінована гілка картки відповідає без LLM, тому агент не отримує `row_number` обраного авто. `calculate_rental_quote` вимагає `car_row_number`, і модель підставила номер із ПОПЕРЕДНЬОГО списку. Доказ: виконання `7620253` о 14:10 UTC повернуло `car_name: "Mazda CX-5 4х4"`; після цього модель записала цю ж назву в стан як `state_car_name`, тому в сторі лишилася Mazda, а не Hummer.

**Виправлено:**

- `car_details` (`7718021`) повертає `row_number` обраного авто.
- Data structure `610329` отримала поле `car_row_number`; гілка картки (модуль 62) його зберігає, `/reset` (модуль 57) чистить.
- Службовий рядок промпту тепер містить «рядок цього авто в каталозі»; правило 16 і опис інструмента `calculate_rental_quote` прямо забороняють брати номер із попереднього списку для іншого авто.
- Агентська гілка (модуль 53) ОБНУЛЯЄ `car_row_number`, щойно модель повідомляє інше авто (`if(state_car_name; ""; 50.car_row_number)`), щоб застарілий номер не пережив авто, якому належав.
- Правило 17: телефон просити прямо, без знака питання («Напишіть, будь ласка, номер телефону — і я зафіксую заявку»), а не «Потрібен номер телефону?».

Методологічний висновок (AGENTS.md п.27): коли детермінована гілка забирає рішення в моделі, їй треба ПОВЕРНУТИ ідентифікатори, які ця гілка створила — інакше модель добере їх із пам'яті розмови.

**Залишилось:** живий тест власника (кнопка → «на 5 днів» → перевірити, що авто в розрахунку збігається) і синхронізація промпту в харнес `7560795` після підтвердження.

## Підтвердження власником і доробка — 2026-10-01 (вечір)

Власник прогнав повний шлях у живому боті: список → кнопка BMW X5 G05 2024 → картка з кнопками Фото/Сторінка авто → «на 5 днів» → розрахунок **на те саме авто** → телефон → «Заявку зафіксовано. Підтверджуєте бронювання?». Вердикт власника: «наче все нормально». Прохання про телефон тепер без знака питання.

**Знайдено при перевірці стану після цього прогону (власник не бачив):** `car_row_number` у записі `chat-358285997` був уже ПОРОЖНІЙ, хоча картку натискали. Причина — перша редакція правила очищення: `if(state_car_name; ""; 50.car_row_number)` стирала номер щоразу, коли модель взагалі згадувала назву авто, а вона повторює ту саму назву і на ходах, де нічого не змінилось. Тобто номер жив рівно один хід: той розрахунок пройшов правильно, але наступний («а на 10 днів?») знову залишився б без номера.

**Виправлено:** порівнянням назв — `if(lower(ifempty(state_car_name; 50.car_name)) = lower(50.car_name); 50.car_row_number; "")`. Обидві гілки формули (KEEP/CLEAR) перевірені одноразовою пробою до пушу (AGENTS.md п.17 і п.27).

**Харнес `7560795` синхронізовано** з живим промптом, модулем 20 і логікою `car_row_number` — відкладену парність закрито.

**Спостереження про тарифи (рішення за власником).** Картка показує «Ціна від 7650 грн./доба» (колонка F), а розрахунок на 5 діб дав 13 050 грн./доба. Перевірка рядка 43: F=7650, R(1–3)=13500, S(4–12)=13050, T(13–29)=11250, U(30+)=7650. Тобто «Ціна від» дорівнює тарифу 30+, дані узгоджені, але клієнт бачить спершу найдешевший тариф, а потім удвічі більший. **Рішення власника (2026-10-01): додати уточнення.** Картка тепер пише «Ціна від 7650 грн./доба (при оренді від 30 діб)», але підпис з'являється ЛИШЕ коли колонка F дорівнює тарифу 30+ (колонка U) у цьому ж рядку — інакше на авто з іншою ціновою структурою підпис брехав би. Перевірено на живих даних: BMW X5 G05 2024 — підпис є, Mercedes GLS (35 грн./км) — підпису немає.

## Етап 7 — Мультимедіа

- [x] **Голосові повідомлення — розгорнуто 2026-10-01** (живий `7506207`, модулі 70 і 72 в агентській гілці).
  `telegram:DownloadFile` (`{{10.message.attachment.file_id}}`) → `openai-gpt-3:CreateTranscription`
  (`gpt-4o-mini-transcribe`, ~$0.003/хв — удвічі дешевше за whisper-1) → агент отримує
  `{{ifempty(10.message.text; 72.text; 10.callback_query.data; "<текст не розпізнано>")}}`.
  Формула визначення мови теж бачить розшифровку, інакше голосові завжди йшли б як `auto`.
- [x] **Фото і документи — розгорнуто 2026-10-02** (живий `7506207`, нова гілка роутера: модулі 80 → 82 → 84 → 86).
  Фільтр `{{10.message.photo[1].file_id}}` з оператором `exist`; гілка читає стан (для мови), викликає
  `request_manager` (`7614599`) з контекстом, **пересилає саме фото** в групу менеджерів
  (`telegram:ForwardMessage`) і відповідає клієнту його мовою. Жодного виклику LLM. Vision відхилено
  (рішення власника 2026-10-01): клієнти шлють переважно документи й скріни — це все одно робота для
  людини, а Vision коштує грошей і піднімає питання персональних даних.
- [ ] Контакт: кнопка «Поділитися контактом» **у момент запиту телефону** (не на початку діалогу) — автозаповнення `client_phone` і `client_name` у стані. Деталі й застереження — у розділі «Заплановані покращення» нижче.
- [x] **Непідтримуваний формат (стікер, відео, аудіофайл) — закрито 2026-10-02 БЕЗ окремої гілки.**
  Такі повідомлення потрапляють в агентську гілку, де `DownloadFile`/транскрипція падають і спрацьовує
  детермінована заглушка в мапері `message`: агент отримує «Клієнт надіслав повідомлення без тексту…
  Коротко попроси написати текстом» і відповідає мовою клієнта. Вимога Етапу 7 («жодної тиші, явна
  зрозуміла відмова») виконана. Окрему гілку свідомо НЕ робив: щоб відрізнити стікер від голосового
  ДО завантаження, потрібні або нормалізовані значення `attachment.type` (їх ніде не задокументовано),
  або здогадки про `mime_type`, якого в стікерів немає. Ціна поточного рішення — один виклик LLM на
  рідкісне повідомлення; ціна «правильної» гілки — непідтверджені припущення в живому боті.

**Definition of Done — ✅ закрито 2026-10-02** (крім контакту, свідомо винесеного в наступну сесію —
див. «Заплановані покращення»): текст, голосові, фото, документи й кнопки обробляються своїми шляхами, усе
інше отримує явну зрозумілу відмову — без тиші (18.2).

| Тип повідомлення | Хто обробляє | LLM |
|---|---|---|
| Текст | агентська гілка | так |
| Голосове | `DownloadFile` + `CreateTranscription` → агент | так |
| Фото / документ | гілка 80-86: менеджеру + пересилання файлу | **ні** |
| Натискання кнопки авто | гілка 60-62: картка авто | **ні** |
| Натискання кнопки мови | гілка 90-94: запис `language_locked` (додано 2026-10-05) | **ні** |
| `/start`, `/reset` | власні гілки | **ні** |
| Стікер, відео, інше | агентська гілка із заглушкою «напишіть текстом» | так |
| Контакт | поки як текст; кнопка «Поділитися контактом» — наступна сесія | — |

---

### Як саме вбудовано голосові (і чому не окремою гілкою роутера)

Очевидне рішення — окрема гілка роутера «це голосове» — не працює: гілки в Make не сходяться назад, тож
агент довелося б дублювати разом із промптом і всіма інструментами. Тому модулі 70/72 стоять ПРЯМО в
агентській гілці, без власних фільтрів, з `onerror: Resume` на обох: на текстовому повідомленні
`DownloadFile` падає (порожній `file_id`), Resume пропускає, транскрипція теж падає й пропускається, агент
працює як раніше. Ціна рішення — 2 зайві операції Make на кожне повідомлення, адресоване агенту
(8 → 10); на `/start`, `/reset` і натискання кнопок вони не витрачаються, бо гілка має свій фільтр.

Деталі, перевірені до пушу: Telegram шле голосові як `.oga`, а OpenAI приймає `.ogg` — тому `fileName`
підставляється своє (`voice.ogg`), а не береться з Telegram. Вихідне поле транскрипції — `text`
(RPC `audioMappings`). `logProbs: false` проставлено явно, бо `validate_module_configuration` додає його
лише в симуляції (AGENTS.md п.5).

**Не зроблено в цьому заході (свідомо, рішення власника — спершу голос):** фото (буде детермінована
передача менеджеру через наявний `request_manager`), контакт (автозаповнення телефону) і детермінована
відмова на стікери/відео.

**Потрібен живий тест власника:** надіслати боту голосове українською і російською — бот має відповісти
по суті сказаного і ТІЄЮ САМОЮ мовою.

## Вибір мови кнопками — ✅ зроблено 2026-10-05 (живий `7506207`)

Замінює хронічний дефект «не завжди розпізнає мову» (скарга власника 2026-10-02, кейс 7
флакав ще 2026-10-01). Причина була структурною: евристика по символах (`ы/э/ё/ъ` → ru,
`і/ї/є/ґ` → uk) сліпа там, де дві мови збігаються літерами («Хочу авто на 5 дней» → `auto`
→ мову обирає модель), і дописування маркерів у формулу цю дірку не закриває ніколи.

### Що саме зроблено

- **Дві кнопки на привітанні `/start`** (модуль 15): «Українська» → `lang:uk`, «Русский» → `lang:ru`.
  Текст привітання двомовний («Оберіть мову / Выберите язык»), бо на цьому кроці мова ще невідома.
  Третій рядок — «Або одразу напишіть, яке авто вас цікавить»: мова не ворота, а необов'язковий
  вибір — хто одразу пише питання, отримує відповідь негайно.
- **Нова гілка роутера** (модулі 90 → 92 → 94), фільтр `text:startwith` `lang:` — той самий механізм, що
  вже працює для `car:`. Читає запис стану, перезаписує його з новою мовою й відповідає одним
  рядком цією ж мовою. **Жодного виклику OpenAI** — 3 операції Make на натискання.
- **Агентська гілка (модулі 50 і 1) отримала умову `text:notstartwith` `lang:`** — інакше на натискання
  спрацювали б два маршрути одночасно (AGENTS.md п.12).

### Ключове рішення: ОКРЕМЕ поле `language_locked`, а не повторне використання `language`

Наперед здавалося, що достатньо записати вибір у наявне поле `language` і дати йому пріоритет.
Це створило б новий дефект: модуль 53 пише в `language` те, що модель визначила цього ходу, тож
одне невиразне повідомлення — і помилковий здогад заморозився б на весь діалог і перебивав
би навіть чітко український текст далі. Тому поля розділені:

| Поле | Значення | Хто пише | Хто читає |
|---|---|---|---|
| `language_locked` | Явний вибір клієнта (кнопка або пряме прохання) | модуль 92; модуль 53 через `state_language` | промпт: `ifempty(50.language_locked; <евристика>)` |
| `language` | Мова, визначена на останньому ході | модуль 53 (як і раніше) | гілка фото (модуль 86), картка авто (модуль 61) |

Так стіким стає ТІЛЬКИ свідомий вибір, а евристика працює для тих, хто нічого не обирав.
Поле `language_locked` додано в структуру даних `610329` (тепер 8 полів).

**Явне прохання словами** («пишіть українською») працює через нове поле `state_language` в
`outputSchema` + правило 15: модель заповнює його ЛИШЕ на пряме прохання, а НЕ за тим, якою мовою
написане повідомлення. Це єдине місце, де модель може зсунути замок — і воно безпечне: помилка
коштує одного невдалого ходу, а не запису в таблицю чи повідомлення менеджеру (AGENTS.md п.22).

### `/reset` більше не забуває мову

До цього модуль 57 перезаписував запис усліпу і очищав `language` разом із даними заявки.
З явним вибором це стало б діркою: клієнт після `/reset` тихо повертався б до евристики, але
привітання з кнопками більше не показується. Тому у гілку `/reset` додано модуль 95
(`datastore:GetRecord` з тим самим фільтром `is /reset`), і модуль 57 переносить `language` і
`language_locked` вперед. Мова — це преференція спілкування, а не дані заявки. Заодно
підтвердження `/reset` (модуль 16) стало двомовним — раніше воно було тільки українське
незалежно від мови клієнта.

Формула тексту модуля 16 свідомо зроблена вложеним `if(95.language_locked = "ru"; …; if(95.language =
"ru"; …; …))`, а не через `if(ifempty(…) = "ru"; …)`: порівняння голого поля з літералом уже
працює в живому боті (модуль 86), а `ifempty()` в лівій частині `=` ніде не перевірений, а його
тихий `null` дав би порожній текст і помилку Telegram, тобто зламаний `/reset` (AGENTS.md п.17).

### Англійської кнопки НЕМАЄ — рішення власника 2026-10-05

Власник: «Якщо англійська зараз не передбачувана, то не будемо її додавати». Причина технічна:
FAQ-таблиця має затверджені тексти лише `answer` (uk) і `answer_ru`. Кнопка «English» змусила б модель
переказувати офіційні умови компанії англійською — прямо проти правила «офіційні факти лише з
`faq_lookup` дослівно». Сам промпт і `outputSchema` en підтримують і далі — клієнт, який напише
англійською, відповідь англійською отримає; немає саме КНОПКИ, яка б ЦЕ ПРОПОНУВАЛА і тим
обіцяла повноцінне обслуговування. Щоб додати третю кнопку потім: завести колонку `answer_en`,
затвердити тексти, научити `faq_lookup` її віддавати — і лише тоді `lang:en`.

### Чого ЦЕ НЕ робить (чесні обмеження)

- Клієнти, які вже листуються з ботом і більше ніколи не натиснуть `/start`, кнопок не побачать і
  залишаються на евристиці, поки не попросять мову словами.
- Натиснута кнопка не зникає з привітання (немає `answerCallbackQuery` / редагування розмітки) — так
  само, як і з кнопками авто, які власник уже перевірив. Повторне натискання просто перезапише те
  саме значення.
- Євристика лишилась недоторканою — вона більше не єдиний механізм, але все ще головний для
  більшості діалогів, бо не всі клієнти будуть натискати кнопку.

### Живий тест 2026-10-05: відповідь у двох мовах одночасно — виправлено

Перший живий прогін кейсу 43 дав мішанину: клієнт натиснув «Русский», написав
українською — і отримав український текст із російською кнопкою
«Другие варианты».

**Діагностика.** Кнопка будується з поля `language`, яке заповнює модель. Вона поставила
туди `ru` — а дізнатися про `ru` вона могла ЛИШЕ зі службового рядка, тобто з
`language_locked`. Отже замок ПРАЦЮВАВ; зламаним був не механізм, а промпт.

**Причина.** Додавши нове джерело істини, я залишив старе. У блоці «Головні заборони»
(самий верх промпта) стояло «Відповідай тією самою мовою, якою написав клієнт», і те саме
дублювало правило 1. `gpt-4o-mini` виконав ОБИДВІ інструкції в різних полях однієї
відповіді: текст — за верхнім правилом, поле `language` — за службовим рядком.

**Виправлення (пуш того самого дня).** Усі три місця тепер вказують на ОДНЕ джерело:

- верхня заборона — «Мова відповіді задана нижче… НАВІТЬ ЯКЩО клієнт це повідомлення
  написав іншою»;
- пояснення під формулою — явний приклад «на УКРАЇНСЬКЕ повідомлення треба відповісти
  РОСІЙСЬКОЮ» + пряма заборона писати текст і `language` різними мовами;
- правило 1 — «Мову reply_text бери з рядка «Мова відповіді»… Якщо там auto — пиши мовою
  останнього повідомлення» (стара поведінка стала фолбеком, а не конкурентом).

Урок записано як AGENTS.md п.29. Це все ще промптове виправлення, тож за п.22 воно
потребує живого підтвердження, а не довіри до формулювання. Детерміновано тут зробити
нічого не можна: текст відповіді пише модель, і перекладати її постфактум кодом було б
дорожче й гірше, ніж прибрати суперечність.

### Директива мови переїхала в `message` — 2026-10-05, третя спроба

Після другого невдалого живого тесту (та сама мішанина: український текст + російська кнопка)
діагноз підтверджено ФАКТАМИ, а не міркуванням: у записі `chat-358285997` сховища `203486`
лежало `language_locked: "ru"`. Отже службовий рядок справді казав `ru`, модель його бачила
й навіть правильно повернула `language: "ru"` — і все одно написала текст українською.
Два переписування системного промпта нічого не змінили → за AGENTS.md п.22 проблема
в МЕХАНІЗМІ, а не у формулюванні.

**Що змінилось.** Для `gpt-4o-mini` мова ОСТАННЬОГО повідомлення користувача сильніша за
будь-яку інструкцію в системному промпті. Тому директива тепер дописується в кінець поля
`message` модуля 1 і написана САМОЮ ЦІЛЬОВОЮ МОВОЮ — тобто працює ще й як мовний прайм,
а не лише як наказ:

```
<текст клієнта>  [[service]] Отвечай ПО-РУССКИ, даже если это сообщение написано на другом языке.
```

Порожній `language_locked` → нічого не дописується, повідомлення йде як раніше.

**Ціна рішення і як її закрито.** Правила 14/17/18 вимагають копіювати останнє повідомлення
клієнта ДОСЛІВНО — отже позначка може потрапити в `client_confirmation`. А там
`SHORT_YES.includes(said)` — ЦЕ ТОЧНИЙ ЗБІГ: «так» + директива дали б `not_confirmed` і
тихо зарізали справжню згоду клієнта. Тому `confirm_booking` (`7675311`) тепер
відрізає все від `[[service]]` ДО перевірки — детерміновано в коді, а не довірою до
промпта (п.22: незворотня дія → гейт у коді). Логіку перевірено локально: «так» з
дописаною директивою далі розпізнається як згода.

Для `submit_lead` і `request_manager` позначка — лише косметика (менеджер міг би побачити
службовий текст у контексті), тому там це закрито новим рядком промпта, а не кодом.
Якщо власник побачить `[[service]]` у групі менеджерів — це однорядкова правка в
`handoff_message.js`.

**IML перевірено пробою ДО пушу** (одноразовий сценарій `7778192`, видалено): квадратні
дужки `[[ ]]` всередині текстового літерала виживають, склеювання `{{a}}{{if(...)}}`
працює, всі три гілки (ru / uk / порожньо) дають те, що треба. Бонусом проба зловила
окрему пастку: сценарій, створений через API з інпутами лише в метаданих
`StartSubscenario` і БЕЗ верхнього блоку `interface`, тихо віддає всі `var.input.*` як null —
перший прогін виглядав як зламаний IML, хоча просто не дійшли дані.

Це все ще не детермінована гарантія — текст відповіді пише модель. Але це найсильніший
канал, який взагалі дає Make (у модуля є лише `systemPrompt` і `message`). Якщо й це не
спрацює — залишається або інша модель, або другий LLM-виклик-перекладач (+операція,
+затримка, +вартість на кожну відповідь).

**Потрібен живий тест власника** — кейси 42–46 в `tests/fixtures/dialogue_regression_cases.md`.

## Заплановані покращення — кнопка контакту (рішення власника 2026-10-02)

Детерміноване покращення без виклику LLM, але НЕ тим механізмом, що вибір мови і картка авто
(там inline-кнопки, а тут потрібна reply-клавіатура) — деталі нижче.


### Кнопка «Поділитися контактом» у момент запиту телефону

**Навіщо.** Зараз бот просить написати номер текстом (правило 17). Кнопка дає: менше втрачених лідів через
друкарські помилки, єдиний формат номера замість «067…»/«+38 067…»/«0 67…», і `client_name` безкоштовно —
Telegram віддає ім'я разом із контактом, а зараз воно в заявках часто порожнє.

**Чому НЕ на початку діалогу (рішення узгоджене 2026-10-02).** Прохання про персональні дані до того, як
клієнт щось отримав, — класичний убивця конверсії: людина прийшла спитати «що є і скільки», а перше, що
бачить, — запит телефону. Кнопка ставиться саме там, де бот і так просить номер: після розрахунку, перед
`submit_lead`.

**Технічні застереження — перевірити ПЕРЕД плануванням реалізації.**

- Кнопка «поділитися контактом» у Telegram — це **reply-кнопка (клавіатура знизу)**, а не inline-кнопка,
  якими користується весь поточний бот. Інший механізм: вона підміняє клавіатуру клієнта, і її треба потім
  прибирати (`remove_keyboard`).
- **У схемі `telegram:WatchUpdates` поля `contact` немає взагалі** (перевірено `app-module_get` 2026-10-01:
  у `message` є `attachment`, `document`, `photo`, `caption`, `text`, але не `contact`). Тобто невідомо, у
  якому вигляді Make віддає розшарений контакт. Перевіряти дешевою пробою: тимчасово зняти сценарій з
  активації, попросити власника надіслати контакт, прочитати сирий payload через `hook-incomings_get`,
  повернути активацію і видалити застряглий елемент за id (AGENTS.md п.13). Якщо поля справді немає —
  знадобиться обхід через `telegram:UniversalAPICall` або читання `attachment`.
- Запис стану `chat-<chat_id>` уже існує і вже має `client_phone`, тому нового сховища не потрібно;
  потрібне хіба що нове поле під ім’я з Telegram.

### Як визначається фото (і чому не через `attachment.type`)

Make нормалізує вкладення в `message.attachment` і завжди заповнює `attachment.type` — у легасі-пейлоаді
видно `{"type": "OtherOrNone"}` для звичайного текстового повідомлення. Але **точних значень для фото,
стікера чи відео немає ні в схемі модуля (`app-module_get` віддає `type` як вільний текст без enum), ні в
документації Make**, а легасі-бот медіа так і не реалізував — тобто перевірити їх можна було б лише живим
надсиланням.

Тому фільтр побудовано не на нормалізованому типі, а на сирому полі, яке Telegram кладе в кожне фото:
`{{10.message.photo[1].file_id}}` з оператором `exist` (і `notexist` в агентській гілці, щоб два маршрути
не спрацювали одночасно). Обидва оператори І індексація масиву `[1]` перевірені одноразовою пробою в обидва
боки до пушу — порожній масив блокує гілку, непорожній пропускає й коректно віддає `file_id`.

**Свідомі рішення цієї гілки:**

- Фото з підписом теж іде менеджеру, а не агенту; підпис передається в `client_messages`, тож менеджер його
  бачить, а клієнту бот пропонує описати запит текстом. Інакше довелося б або ігнорувати фото, або
  відповідати двома повідомленнями одразу.
- У групу менеджерів іде спершу текстовий контекст (`request_manager` робить `getChat` і додає ім'я та
  username), а наступним повідомленням — саме фото. Менеджер бачить і хто написав, і що саме надіслав.
- **Відхилення від правила AGENTS.md про `manager_group_chat_id`:** цей chat_id тепер зустрічається у ДВОХ
  місцях — у `handoff_to_manager` (`7614599`) і в модулі 84 головного сценарію. Альтернатива — перенести
  пересилання всередину `7614599` — вимагала б роутера в тому сценарії (інакше фільтр на модулі обірвав би
  гілку до `ReturnData` і зламав інструмент, яким користується агент). Свідомо обрано дублювання; якщо група
  зміниться, оновити треба обидва місця.

**Залишилось в Етапі 7:** детермінована відмова на стікери/відео/документи. Зараз вони потрапляють в
агентську гілку, де `DownloadFile`/транскрипція падають і спрацьовує текстова заглушка — клієнт отримує
ввічливе «напишіть текстом», але ціною виклику LLM.

**Потрібен живий тест власника:** надіслати боту фото (з підписом і без) — у групі менеджерів має з'явитися
контекст + саме фото, а клієнту прийти коротка відповідь його мовою.

### Документи і шапка повідомлення менеджеру — 2026-10-02 (завершення Етапу 7)

- **Документи додані в ту саму гілку, що й фото.** Фільтр модуля 80 став OR: `photo[1].file_id` АБО
  `document.file_id`; агентська гілка отримала обидві умови `notexist`. Причина: у прокаті документи
  (скани прав, паспорта, договору) клієнти шлють саме файлом, і для бота це така сама робота для людини,
  як фото. `reason` тепер підставляється формулою (`Фото від клієнта` / `Документ від клієнта`), а в
  `client_messages` іде підпис або ім'я файлу.
- **Шапка повідомлення менеджеру виправлена** (`handoff_message.js` у `7614599`): раніше там завжди стояло
  «🙋 Клієнт просить зв'язатися з менеджером», хоча у випадку файлу клієнт нічого не просив — ескалював бот.
  Тепер при `reason`, що починається з «Фото»/«Документ»/«Файл», шапка — «📎 Клієнт надіслав файл — потрібен
  перегляд». Дискримінатор свідомо взято з `reason`, а не з нового поля інтерфейсу: кожне поле інтерфейсу
  підсценарію Make показує агентові як аргумент інструмента (п.18), і модель могла б його заповнювати
  навмання. Префікси треба тримати синхронними з модулем 82 головного сценарію — це записано в коментарі.

## Етап 8 — Надійність і проміоушен

- [x] **Retry Error Handler і incomplete executions — зроблено 2026-10-05 для живого `7506207`.** `scenario.dlq` увімкнено, всі модулі крім тригера мають обробник. Деталі й таблиця вибору — у розділі нижче. Підсценарії-інструменти пройдено 2026-10-06 — див. розділ нижче.
- [ ] Side-by-side: той самий тест-набір на legacy DEV і новому DEV, порівняти якість і вартість/латентність.
- [ ] Explicit backup + review перед промоушеном DEV → STAGE; PROD — лише після окремого затвердження власником (AGENTS.md).

### Обробники помилок і incomplete executions — 2026-10-05 (живий `7506207`)

До цієї правки **будь-яка** необроблена помилка вимикала весь сценарій, а вихідний payload
лишався в черзі вебхука — і кожне повторне ввімкнення віддавало його знову й знову (AGENTS.md
п.13, це ставалося двічі за один день). Без обробника були: читання дедупу, САМ агент і всі
п'ять відправок у Telegram.

**Головна зміна — `scenario.dlq: false → true`** («Allow storing of incomplete executions»).
Тепер помилка паркується в Incomplete Executions, а не валить бота. Одна галочка, але саме вона
закриває основний сценарій відмови, описаний у п.13.

**Обробники підібрані під кожен модуль, а не навішані гамузом:**

| Модуль | Обробник | Чому саме так |
|---|---|---|
| 11 `ExistRecord` (дедуп) | Resume | Збій ЧИТАННЯ дедупу означає «не знаємо, чи це дубль». Продовжити — ризик рідкісної подвійної відповіді; зупинитись — гарантована тиша. Обираємо перше |
| 1 `RunLocalAIAgent` | Resume | У модуля 13 УЖЕ лежить запасний текст «Вибачте, зараз виникла технічна затримка…» третім аргументом `ifempty` — написаний саме для цього і досі недосяжний, бо агент, що ПАДАЄ, до нього не доходив. Resume робить його досяжним |
| 13, 15, 16, 86, 94 `SendReplyMessage` | Break (retry) | Текст лишається валідним, тож повтор справді доставляє повідомлення. `count=2, interval=1 хв` — дефолтні 15 хвилин для чату безглузді |
| 12 `AddRecord` (дедуп) | Ignore (було) | Duplicate key там означає «вже оброблено» |
| решта | Resume (було) | — |

**Чому агент НЕ на retry.** Правильна відповідь, доставлена через хвилину-дві, прилітає поза
контекстом розмови, а клієнт весь цей час дивиться в порожнечу. Для чату негайна чесна
відповідь краща за пізню правильну. Стан при цьому не губиться: модуль 53 через `ifempty`
падає на збережені значення.

**Побічний ефект пушу, який варто знати.** Відповідь на `scenarios_update` повернула
`isinvalid: true`, `islinked: false`, `isActive: false` — тобто сценарій вимкнувся. Після
`scenarios_activate` він одразу став валідним і активним, черга вебхука порожня. Попередні
пуші цього дня активність не збивали; єдина структурна відмінність цього — зміна прапорця
`dlq`, але я цього не доводив, тому формулюю як спостереження, а не як причину. Практичний
висновок записано в AGENTS.md п.31: після КОЖНОГО пушу в живий instant-сценарій перевіряти
`isActive`, а не лише `isinvalid`.

**Що НЕ зроблено в цьому заході (свідомо):** обробники у семи підсценаріях-інструментах
(`7550090`, `7583978`, `7614599`, `7620253`, `7674433`, `7675311`, `7718021`). Вони працюють
on-demand, тож їхня помилка не вимикає вебхук-сценарій, а Resume на модулі 1 тепер дає клієнту
відповідь навіть коли інструмент упав. Але збій усередині `submit_lead` чи `confirm_booking`
усе одно означає втрачену заявку — це наступний крок Етапу 8, а не закритий.

### Обробники в підсценаріях-інструментах — 2026-10-06

Аудит усіх восьми блюпрінтів (скрипт по `onerror` кожного модуля) дав три різні картини, і лише
дві з них потребували правок.

**`submit_lead` (`7674433`) і `confirm_booking` (`7675311`) — виправлено.** У кожного запис у
Google Sheets (`addRow` / `updateRow`) не мав обробника взагалі. Збій Sheets валив виконання:
менеджер не отримував нічого, клієнт діставав загальне «технічна затримка», заявка зникала.
Тепер обидва на `Resume`, а повідомлення менеджеру несе результат запису:

- `submit_lead`: «Рядок у таблиці: N» або «⚠️ НЕ ЗАПИСАНО (збій Google Sheets) — занесіть
  заявку вручну». Сигнал — `6.rowNumber` (перевірено через `app-module_get`).
- `confirm_booking`: «Рядок у таблиці: N — статус оновлено на booked» або «⚠️ СТАТУС НЕ
  ОНОВЛЕНО … позначте вручну». Сигнал — `6.updatedCells`.

Сенс компромісу: заявка доходить до ЛЮДИНИ навіть тоді, коли таблиця недоступна, і людина
бачить, що таблицю треба поправити руками. Втрачена заявка — гірше за розбіжність із таблицею.

`ReturnData` свідомо лишає статус `created`/`booked` у цих випадках: з точки зору клієнта запит
справді прийнято — ним займається менеджер. Казати клієнту «не вийшло» там, де лід уже в
менеджера, означало б втратити його даремно.

**`handoff_to_manager` (`7614599`) — змін НЕ потребує.** Він уже спроєктований правильно:
`getChat` і відправка в групу мають `Resume`, а `ReturnData` віддає
`sent = if(3.message_id; "yes"; "no")` — тобто при невдалій відправці агент чесно дізнається
«не надіслав» і за правилом 14 просить телефон. Нічого не чіпав.

**`calculate_rental_quote` (`7620253`) і `faq_lookup` (`7583978`) — змін НЕ потребують.**
У калькулятора `Ignore` стоїть на читанні рядка авто, але код далі має власні запобіжники
(`no_car` / `calculator_blocked`), які промпт обробляє людською відповіддю. У `faq_lookup`
`Ignore` стоїть на дописуванні в «Unanswered» — це best-effort лог у кінці потоку, де відкинути
бандл і є правильною поведінкою.

**Самокорекція, щоб не лишити в документації неправду.** Спершу я вирішив, що `Ignore` на
першому модулі з даними «вбиває маршрут, і `ReturnData` не спрацьовує», і на цій підставі
поміняв його на `Resume` у двох сценаріях. Перевіривши далі, визнаю: це **не доведено**. За
AGENTS.md п.20 `BasicAggregator` видає рівно один бандл навіть тоді, коли фідер не дав жодного,
а обидва ці `filterRows` стоять саме перед агрегатором. Отже і з `Ignore`, і з `Resume` код нижче
отримав би той самий «порожній» бандл і відпрацював однаково. Заміну лишаю (Resume семантично
означає «продовжити з підставним значенням», що тут і потрібно), але вона — прибирання, а не
виправлення втрати заявок. Реальна користь цього заходу — обробники на записах у таблицю й
попередження менеджеру.

### Знахідки повного прогону і їх виправлення — 2026-10-07

Повний прогін harness `7560795` (22 запуски) дав три діалогові знахідки та одну з даними
каталогу — повний журнал у `tests/fixtures/dialogue_regression_cases.md`. Дві з них виправлені
одним пушем у `7506207` і `7560795` (промпт тепер 50 рядків):

- **Межа асортименту (знахідка 1).** Новий пункт у блоку `## Ролі`: LuxServis здає в оренду
  ЛИШЕ легкові авто та мікроавтобуси з каталогу; про все інше — одне речення і НІКОЛИ не
  «немає в наявності». До цього промпт ніде не говорив, ЩО компанія здає — лише ЯК
  відповідати, тож моделі було нічого застосувати (AGENTS.md п.32).
- **Непрохана застава (знахідка 3).** Формат рядка авто в правилі 8 став виключним
  («РІВНО … БЕЗ застави, класу чи будь-яких інших полів») замість третього
  переформулювання поведінкового правила, яке модель уже двічі зігнорувала.
- **Знахідку 2 свідомо не торкав.** `handoff_to_manager: true` при тому, що бот лише
  ПРОПОНУЄ передати запит: у живому сценарії це поле не читає жоден модуль
  (перевірено за `executions_list` сценарію `7614599` — `request_manager` не викликався,
  у групу менеджерів нічого не пішло), а третя одночасна правка промпта зробила б
  неможливим віднести результат до причини.
- **Знахідка 4 — дані, не бот.** Mercedes Maybach S, W223 AMG і G class мають «грн./км»
  замість «грн./доба» і 3 місця, Hummer H2 — «20 грн./км, 14 місць». Правити треба таблицю —
  це ручна робота власника, бот показує дослівно те, що там стоїть.

Після пушу живий блюпрінт побайтово збігся з наміром, сценарій лишився `isActive: true`
(на відміну від пушу етапу 8 — AGENTS.md п.31). Скрипт дзеркалення харнеса тепер копіює з
живого агента й поле `message` — раніше воно було зафіксоване в скрипті assert-ом і тому
могло розійтись після переносу директиви мови в `message`. Розбіжність між агентом і
харнесом лишається рівно в трьох підстановках.

Перевірка — два точкові прогони харнеса, оба зелені: «Потрібен катер на вихідні» → рівно
одне речення «Допомагаю лише з орендою авто LuxServis.»; «які позашляховики можещ
запропонувати?» → три рядки точно у форматі, без застави й класу, `button_count: 4`.

### Живе тестування в Telegram — 2026-10-21

Пройдено 10 із 12 кроків чекліста безпосередньо в живому боті (Telegram Web з акаунта
власника, з його дозволу). Голосове й фото в групу менеджерів лишились неперевіреними:
перше потребує мікрофона, друге — Telegram Web взагалі не тримає `input[type=file]` у DOM,
створюючи його в мить кліку разом із системним діалогом.

Підтвердилось живцем: мовний замок (українське питання → російська відповідь),
формат рядка авто без застави, межа асортименту («катер»), картка авто, розрахунок саме
для тапнутого авто, `/reset` із збереженням мови.

**Три дефекти, два з них платформні.** Деталі в AGENTS.md пп.33–35.

1. **`Math.random()` у `code:ExecuteCode` детермінований.** Перетас у `search_catalog` був
   декорацією: з 30 позашляховиків кожен клієнт бачив ті самі три. Замінено на mulberry32,
   засіяний від `Date.now()`. Це закриває «перевірку розподілу випадкового вибору»,
   що висіла з етапу 3 — розподілу не було.
2. **`ifempty()` двохаргументний.** Все після другого аргументу відкидається мовчки.
   Чотири живі маппери на це покладались. Найважливіший — `message` агента: туди не
   доходили ні `callback_query.data`, ні запасний текст, тож натискання кнопки й будь-яке
   повідомлення без тексту приходили до моделі ПОРОЖНІМИ. Звідси й «ті самі авто»,
   і «бот проігнорував стікер». Виправлено вкладенням.
3. **Аварія, спричинена правкою етапу 8.** Порожній текст → Telegram 400 → `Break` зробив два
   повтори з тим самим значенням → паркування → за послідовної обробки стала вся черга,
   і бот не відповідав нікому. Модуль 13 тепер `Resume` плюс `trim()`. Зняти запарковане
   виконання через API неможливо — це зробив власник у Make UI.

**Методичний висновок.** Після виправлення перетасу симптом «ті самі авто» було
оголошено закритим. Це було передчасно: причина була справжня, але не єдина.
Перевірка не в тому, чи механізм пояснює симптом, а чи пояснює його ПОВНІСТЮ:
випадковий перетас ніяк не пояснював, чому модель жодного разу не згадала про пошук
нових варіантів.

### База DEV для порівняння з legacy — 2026-10-21

Зібрано з `executions_list` за живими виконаннями дня (лише успішні). Секундомір не потрібен —
коли власник прожене ті самі фрази в legacy, порівнюємо ці ж три стовпці.

| Тип ходу | Операцій | Сантикредитів | Тривалість |
|---|---|---|---|
| Хід агента з одним викликом інструмента | 10 | 1100 | 6.6–16.7 с, медіана ≈ 12 с (n=11) |
| Картка авто (тап кнопки, без LLM) | 5 | 500 | 4.0 с |
| `/reset` і тап мови | 6 | 600 | 0.7–1.3 с |
| `/start` | 4 | 400 | 0.7 с |

Два висновки відразу. Перший: детерміновані гілки на порядок дешевші й швидші за хід агента,
тож кожна відібрана в LLM робота окупається двічі. Другий: розкид 6.6–16.7 с на одному й тому ж
типі ходу — це розкид OpenAI, а не нашого коду; порівнювати з legacy треба медіану по багатьох
ходах, а не один замір.

### Рішення власника й правки — 2026-10-22

Власник підтвердив голосове (попросив позашляховик — бот запропонував), тож із
чекліста лишається неперевіреним лише фото в групу менеджерів.

**Авто з водієм — показуємо з позначкою (варіант 2).** `search_catalog` тепер приймає
`language` і дописує до `price` примітку «(лише з водієм, від 3 год)» / «(только с
водителем, от 3 ч)», коли одиниця ціни — за кілометр, плюс віддає `driver_only: true`.
Примітка їде саме в `price`, бо правило 8 вже змушує модель копіювати ціну дослівно —
окреме правило «додай позначку для таких авто» було б саме тим правилом про
намір, які `gpt-4o-mini` губить (AGENTS.md пп.25/32). Та сама позначка додана в картку
авто (`7718021`): інакше екран, на якому клієнт вирішує, був би єдиним, де умова
зникає. Картку перевірено локально через node, а не запуском сценарію: будь-який його
запуск надсилає реальне повідомлення в Telegram.

**Усі п’ять відправок — `Resume`.** Модулі 15, 16, 86, 94 переведено з `Break` за рішенням
власника. Ціна рішення, сказана прямо: тимчасова помилка Telegram тепер губить одне
повідомлення замість двох повторів — але жодна відправка більше не може запаркувати
виконання й зупинити чергу всього бота (AGENTS.md п.34).

**FAQ: два рядки чекають на ручне додавання.** Власник дав політику щодо причепа
(«за погодженням») і затвердив текст про гарантію ціни. Записати їх у таблицю не
вдалося: створення одноразового сценарію для допису заблокував класифікатор дозволів
(запис у зовнішню систему). Готові рядки передано власникові в чат — це й так
узгоджується з правилом «всі тексти FAQ затверджує власник».

### Порівняння з legacy — 2026-10-22

Шість однакових фраз у обидва боти: legacy `@LuxserviceOleksandr_bot` (сценарій `6906644`) і
новий `@LuxserviceNew_bot` (`7506207`). Перед прогоном стан нового бота очищено (свіжа гілка,
без мовного замка), щоб обидва зустріли клієнта однаково. Фрази без телефону —
заявок у жодну таблицю не створено.

| Фраза | Legacy | Новий |
|---|---|---|
| «потрібен позашляховик» | 3 авто, клас + КПП + ціна | 3 авто, ціна + місця, кнопки |
| «гелентваген» | **не знайшов**, повідомив менеджерів | знайшов Mercedes G class |
| Toyota RAV4, 3 доби | 3600/доба, 10800, старт 42300 | ті самі цифри до гривні |
| «яка застава?» | **31 500 грн для RAV4** із застереженням | загальна відповідь із FAQ, без суми |
| «нужен седан подешевле» | відповів українською | **текст укр., кнопка рос.** — змішано |
| «потрібен катер» | **запропонував Polo, Fabia, Fiesta** | «Допомагаю лише з орендою авто LuxServis.» |

**Цифри за ці самі шість ходів** (`executions_list`, лише успішні):

| | Legacy | Новий |
|---|---|---|
| Операцій на хід | 13–17 | 10 (стало) |
| Сантикредитів за 6 ходів | **10 100** | **6 600** |
| Тривалість, медіана | 17.0 с | 15.6 с |
| Тривалість, середнє | 17.6 с | 19.4 с |

Новий бот вийшов приблизно на третину дешевшим за ті самі діалоги, за схожої швидкості.
**Це спростовує очікування з AGENTS.md п.10**, де сказано, що агентна архітектура структурно
дорожча за одновикликний legacy. Застереження, без якого висновок був би нечесний: кожен із
цих шести ходів мав рівно ОДИН виклик інструмента. Хід із двома викликами коштуватиме
дорожче, і п.10 для таких ходів лишається чинним.

**Дві знахідки не на користь нового бота.**

1. **Застава без суми.** Клієнт щойно отримав розрахунок для RAV4 із депозитом 31 500 грн,
   а на питання «яка застава?» одержав загальне «залежить від класу та моделі». Правило 11
   веде питання про заставу в `faq_lookup`, і модель обрала FAQ замість конкретної цифри,
   яку сама ж щойно назвала. Legacy тут корисніший.

2. **Змішана мова без натискання кнопки.** На «нужен седан подешевле» текст вийшов
   український («5 місць», «Яке авто підходить?»), а кнопка — російська («Другие варианты»).
   Причина точна: директива `[[service]]` у маппері `message` (AGENTS.md п.30) додається
   лише коли `50.language_locked` дорівнює ru або uk — тобто лише для клієнта, який ТИСНУВ
   кнопку мови. Якщо мова визначається евристикою, директиви немає зовсім, і модель
   ставить `language: "ru"` (звідси російська кнопка), а текст пише за інерцією гілки
   розмови. Цей випадок досі ніколи не перевірявся: усі мовні тести від 5 жовтня йшли
   із зафіксованою мовою.

   ВИПРАВЛЕНО того ж дня — див. розділ «Закрито: мова відповіді для клієнта, який НЕ
   тиснув кнопку» нижче. Окремий модуль-змінна було свідомо НЕ взято: зонд показав, що
   `util:SetVariable2` коштує 1 операцію за хід. Замість цього вираз витягується із самого
   промпта на етапі патча, тому копії гарантовано ідентичні й нічого не коштують.

### Закрито: мова відповіді для клієнта, який НЕ тиснув кнопку — 2026-10-22

Власник: «По мові давай реалізуєм як ти запропонував», «Закривай мовне питання першочергово».

**Що було зломано.** Директива `[[service]]` у маппері `message` модуля 1 додавалась по умові
`if(50.language_locked = "ru"; ...)` — тобто лише для клієнта, який натиснув кнопку мови. Службовий
рядок промпта водночас брав мову як `ifempty(50.language_locked; <евристика на 16 гілок>)`. У
більшості реальних діалогів `language_locked` порожній, тому директиви не було зовсім, і
єдиним мовним сигналом залишався системний промпт — саме те, що AGENTS.md п.30 вже
визнав непрацездатним. 17 днів це не було видно, бо всі мовні тести від 5 жовтня
писались під перевірку самої кнопки — усі йшли із зафіксованою мовою.

**Відступ від власної ж пропозиції, і чому.** Пропонувався окремий модуль-змінна
(`util:SetVariable2`), який рахує мову один раз. Одноразовий зонд його порахував: З модулем
— 1 операція / 100 centicredits за запуск, БЕЗ нього — 0 / 0. Для `7506207` це приблизно
+9% до кожного ходу — постійна плата ради запобігання дрейфу, який запобігається
безкоштовно — assert'ом на етапі патча. Тому зробив інакше: скрипт ВИТЯГУЄ вираз
`ifempty(50.language_locked; ...)` із службового рядка промпта і вставляє його в `message`,
з перевіркою, що вираз зустрічається рівно двічі в `message` і раз у `systemPrompt`.
Виглядає гірше (три копії на 1660 символів), коштує 0 і не може розійтись.

**Як перевірено.** Спершу IML-зонд на всі чотири гілки (без замка + російська → RU;
без замка + українська → UK; замок ru + українське повідомлення → RU; нерозпізнане →
`auto`, директиви немає). Потім пуш у живий `7506207` (live == дзеркало, байт у байт) і
реальний тест у `@LuxserviceNew_bot`: «потрібен позашляховик» (українська відповідь, інерція
задана) → «нужен седан подешевле» → відповідь ПОВНІСТЮ російська разом із кнопкою.
До фіксу це саме повідомлення давало український текст під російською кнопкою.

**Харнес.** `7560795` зібрано заново з живого агента скриптом (AGENTS.md п.28) і пушнуто:
три поля різнились від живого — маппер `message`, `systemPrompt` (правила 7 і 8) і опис
інструмента `search_catalog` (параметр `language`). Один прогін після пушу (`chat_key`
`langfix-1022` із `language_locked: "ru"`, українське повідомлення) — відповідь російська,
кнопка «Другие варианты», помилок ініціалізації немає.

**Дрібниця, яку свідомо НЕ чіпав.** У російській відповіді ціна виходить як
«7650 грн./доба, 7 мест» — одиниця всередині `price` лишається українською, бо правило 8
вимагає брати `price` ДОСЛІВНО (і саме це зберігає позначку «лише з водієм»). Це
косметика, а не дезінформація; виправляти її промптом означало б ослабити правило
«дослівно» — якщо потрібно, правильне місце для фіксу — код `search_catalog`.

**Definition of Done:** новий бот проходить весь regression-набір стабільно (не одноразово), має задокументовану latency/cost порівняно з legacy, і власник явно підтвердив перехід у STAGE.

---

## Що свідомо відкладено (не Етап 1–8)

- `CreateInvoice`/DocAI та `SendEmail` — після стабілізації основного діалогу (розділ 12 архітектурного документа: "Не потрібно додавати DocAI та EmailSender як інструменти на першому етапі").
- Промокоди, допродаж, оплата, календар менеджера, автонагадування — розділ 14 архітектурного документа, етап оптимізації.
