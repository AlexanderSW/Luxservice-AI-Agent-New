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
- [ ] Додати Data Store `processed_updates` (dedup по `update_id`) і Data Store сесії клієнта (`chat_id`).
- [ ] Налаштувати `RunLocalAIAgent`: `connection` (Етап 0.1), `threadId = chat.id`, `system_prompt = prompts/agent/system.md`, `output schema = schemas/agent_output.schema.json`, `history count ≈ 12–20`, tools = `[]`.
- [ ] Додати **гарантований fallback**: якщо `reply_text` порожній або модуль агента впав — детермінований canned-текст замість тихого завершення (розділ 18.2).
- [ ] `Telegram Bot → Send a Text Message`.
- [ ] Ручний тест: 5–10 повідомлень (uk/ru/en, /start, /reset) у живому DEV-боті; підтвердити пам'ять діалогу між повідомленнями.

**Definition of Done:** живий DEV-бот відповідає на довільний текст структуровано, жодне повідомлення не залишається без відповіді, `/start`/`/reset` обробляються детерміновано (без LLM).

---

## Етап 3 — `SearchCars` (`search_catalog`) і кнопки вибору авто

- [ ] Google Sheets `Search Rows` (ліміт 500, потрібний тег) → Text Aggregator → Make Code — портувати `make/modules/random_car_selector.js` (Fisher–Yates без повторів, виключення попередніх при "інші варіанти", згідно `config/car_selection.json`).
- [ ] Код генерує inline-кнопки (`choice_1..3`, `other_options`) і повертає точний список моделей; агент пише лише один вступний рядок — текст і кнопки не повинні розходитись (legacy вимога, розділ 6.1 архітектурного документа).
- [ ] Підключити `search_catalog` як tool агента.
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
