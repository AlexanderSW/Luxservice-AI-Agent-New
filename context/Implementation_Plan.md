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
- [x] `pick_random_cars` (`code:ExecuteCode`, Fisher–Yates, `items`/`count`/`exclude`) — inline tool. Живий тест → 3 випадкові унікальні авто. **Нюанс:** `picked[]` містить JSON-рядки, не об'єкти (Code-модуль серіалізує масив без явної схеми) — LLM зазвичай парсить нормально, вдосконалити пізніше за потреби.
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

### Залишилось

- [ ] Кнопки вибору авто (`choice_1..3`, `other_options`) — зараз агент лише текстом описує підібрані авто; портувати логіку з `make/modules/car_media_buttons.js`/`config/car_selection.json` (`exclude_previous_on_alternative_request`).
- [ ] Порівняти вибірку з `tests/fixtures/car_candidates.txt` на детермінізм і рівномірність розподілу (без повторів у межах однієї сесії).
- [ ] `GetCarDetails` — окремий tool або розширення `search_catalog` з повними полями (ціна за терміни, застава, фото, `car_url`).

**Definition of Done:** підбір авто випадковий і без дублів, кнопки відповідають тексту, `GetCarDetails` не вигадує характеристики поза таблицею.

---

## Етап 4 — Стан діалогу та розрахунок вартості

- [ ] `get_dialog_state` / `save_dialog_state` як tools над Data Store; **merge, не replace** (розділ 18.4) — явний unit-тест на кейс "вибір авто → коротке уточнення → авто не втрачається".
- [ ] `calculate_rental_quote` — портувати `rental_calculator.js` + `quote_builder.js` + `rental_period.js` + `period_parser.js`; вхід/вихід за `schemas/rental_calculator_request.schema.json` і `schemas/rental_quote.schema.json`.
- [ ] `GetRentalTerms` — статичні умови з knowledge-файлу, змінні дані — через tool; заборона вигадування (18.1) обов'язкова тут, не лише в `CheckAvailability`.

**Definition of Done:** повторний запит того самого клієнта коректно бачить раніше збережені дані; ціна завжди походить з `calculate_rental_quote`, ніколи не з тексту моделі.

---

## Етап 5 — Заявка, handoff, підтвердження

- [ ] `UpdateLead`/`submit_lead`: ідемпотентність за ключем `chat_id + car + period`; валідація обов'язкових полів **всередині інструменту**, не лише в промпті.
- [ ] `HandoffToManager`: одне джерело правди для детекції "потрібен менеджер" (18.6); короткий, а не технічний, текст у групу менеджерів (розділ 11); allow-list менеджерів, якщо визначено в Етапі 0.5.
- [ ] `ConfirmBooking`: спрацьовує лише після явної фрази підтвердження (розділ 6.6); до цього — статус не вище `ready_for_confirmation`.
- [ ] `ResetSession`: повне очищення на `/reset`/"нова заявка"; часткове — лише залежні поля при зміні авто.

**Definition of Done:** дубль ліда неможливий при повторному Telegram-апдейті; передача менеджеру відбувається один раз і зупиняє автоматичний продаж діалогу (розділ 11, п. 5).

---

## Етап 6 — FAQ/RAG і регресійне порівняння з legacy

- [ ] `faq_lookup` (`GetRentalTerms` розширення або окремий tool) з жорстким правилом 18.1.
- [ ] Явний regression-тест мови відповіді (18.3): uk/ru/en запит → відповідь тією ж мовою, на кожен реліз.
- [ ] Прогнати `tests/fixtures/rag_evaluation_cases.json` (50 кейсів) на живому новому боті; порівняти pass rate із базовою лінією legacy (48% strict). Мета — суттєво вище, з особливим фокусом на категорії "Unsupported rules invented" і "Multilingual", де legacy провалився повністю.
- [ ] Зафіксувати результат у `tests/results/` за зразком legacy.

**Definition of Done:** pass rate задокументований і вищий за 48%; жоден кейс категорії "вигадана політика компанії" не провалений.

---

## Етап 7 — Мультимедіа

- [ ] Голосові повідомлення: `Get a File` → транскрипція → `normalized_text` → агент.
- [ ] Фото/документи: vision/OCR або прямий handoff менеджеру.
- [ ] Контакт: автозаповнення `client_phone` (+ `client_name`, якщо є) через `save_dialog_state`.
- [ ] Непідтримуваний формат: детермінована відповідь без LLM (розділ 4, Гілка 6).

**Definition of Done:** усі типи вхідних повідомлень або обробляються, або отримують явну зрозумілу відмову — без тиші (18.2 поширюється і сюди).

---

## Етап 8 — Надійність і проміоушен

- [ ] Retry Error Handler на Telegram/LLM/Sheets модулях; збереження incomplete executions.
- [ ] Side-by-side: той самий тест-набір на legacy DEV і новому DEV, порівняти якість і вартість/латентність.
- [ ] Explicit backup + review перед промоушеном DEV → STAGE; PROD — лише після окремого затвердження власником (AGENTS.md).

**Definition of Done:** новий бот проходить весь regression-набір стабільно (не одноразово), має задокументовану latency/cost порівняно з legacy, і власник явно підтвердив перехід у STAGE.

---

## Що свідомо відкладено (не Етап 1–8)

- `CreateInvoice`/DocAI та `SendEmail` — після стабілізації основного діалогу (розділ 12 архітектурного документа: "Не потрібно додавати DocAI та EmailSender як інструменти на першому етапі").
- Промокоди, допродаж, оплата, календар менеджера, автонагадування — розділ 14 архітектурного документа, етап оптимізації.
