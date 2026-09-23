# AGENTS.md — Luxservice AI Agent (new Make "AI Agents")

## Purpose

Local source of truth for the Telegram assistant rebuilt on Make's new **AI Agents** feature (`ai-local-agent:RunLocalAIAgent`). Functional parity target: legacy scenario "Telegram Assistent". Legacy project (read-only reference): `..\AI_agent`.

## Environments

- DEV: `[DEV] Luxservice AI Agent`, Make scenario ID `7506207`, team `1769441`, org `7767488`, zone `eu1.make.com`.
- Legacy reference: `[DEV] Telegram Assistent`, ID `6906644`. Never modify legacy STAGE `5952750` or PROD `6749835` from this project.
- DEV Telegram bot: `@LuxserviceNew_bot` (dedicated, separate from the legacy DEV bot). Token lives only in local `.env` (`TELEGRAM_DEV_BOT_TOKEN`, gitignored) — never commit it or paste it into any tracked file.
- Session Data Store for DEV: reuse the same legacy DEV data store (owner decision, 2026-09-22) — not yet wired into the scenario (planned for Stage 4). Dedup Data Store (`processed_updates`) is a NEW dedicated store, not shared with legacy.
- Car catalog: **new dedicated** Google Sheet `1thzqT25nwcUKHh-DIHxrgSuqwe0tacJ-Tq0YCQNJqbw` ("Авто LuxServis DEV"), tab "Авто LuxServis" — NOT the legacy sheet. Full column map in `config/agent_config.json` (`catalog`). Reuses the existing Google connection `7641895` ("Test form").
- Language rollout: uk + ru required from Stage 1; en is deferred to a later stage (owner decision, 2026-09-22).
- Manager handoff group: same Telegram group as the legacy bot (owner decision, 2026-09-22). Chat ID lives in `config/agent_config.json` (`manager_group_chat_id`) — read it from there, never hard-code it again in prompts or individual Telegram modules (this was audit finding #11 in the legacy bot).

## Canonical paths

- `make/DEV/DEV_Luxservice_AI_Agent.blueprint.json` — current DEV export.
- `make/reference/LEGACY_DEV_Telegram_Assistent.blueprint.json` — legacy flow for parity checks.
- `config/agent_config.json` — agent settings and planned tools.
- `prompts/agent/system.md` — agent system prompt; `prompts/shared/parser.md` — legacy parser (source of extraction rules).
- `schemas/agent_output.schema.json` — structured agent response.
- `make/modules/*.js` — deterministic logic reused as tool code.
- `context/Agent_Design.md` — design proposal.
- `context/Implementation_Plan.md` — staged build-out plan with concrete IDs, decisions and running notes; check this first before starting work on any stage.

## Make safety

1. Inspect the live DEV blueprint before any edit; save a full backup to `make/DEV/backups/` first.
2. Preserve connections and webhook references. One focused change at a time.
3. Do not expose webhook URLs, tokens, API keys or real client data.
4. Telegram webhook scenarios use immediate scheduling.
5. Validate module configs with `validate_module_configuration` before pushing a blueprint — but know its limits (see `context/Implementation_Plan.md` Stage 2 "Знайдені й виправлені live-баги"): it accepts filter operator IDs that Make's runtime silently rejects (e.g. `boolean:false` isn't real — use `text:notequal`/`text:equal`), and its "appliedDefaults" (e.g. `ai-local-agent`'s `defaultModel`) are simulation-only and must still be set explicitly in the pushed mapper. After pushing, prefer execution logs (`executions_list`/`executions_get-detail`) over `scenarios_get`'s `isinvalid`/`isActive`/`islinked` flags, which can be transiently stale.
6. `RunLocalAIAgent.tools[]` items are **inline**: `{name, description, flow: [exactly one module]}` — no `StartSubscenario`/`ReturnData` wrapper (Make adds it automatically; adding it yourself errors "must contain exactly one module"). `google-sheets:filterRows`'s row-filter operator vocabulary is different from the blueprint-filter one — valid values: `text:contain:ci` (not `contains`), `text:equal`, `number:*`, `boolean:equal`, etc. (full enum surfaces from `validate_module_configuration` on an invalid guess). `filterRows` also has NO column-projection option (checked via `app-module_get`) — it always returns full rows, which can blow up agent context on wide sheets. See `context/Implementation_Plan.md` Stage 3 for the full working example (`search_catalog` + `pick_random_cars`) and the multi-step "scenario tool" mechanism below.
7. **Multi-step tool logic** (more than one module) is NOT supported inline — the platform error says to use "a scenario tool". The CORRECT module for this is **`scenario-service:CallSubscenario`** (NOT `scenario-service:RunScenario` — that one is a dead end: `app-modules_list` surfaces it with `usage:"tool"` and label "Run a Scenario", but it's flagged `"public": false`, and both `validate_module_configuration` and `scenarios_create` fail on it with an RPC resolution error / `Internal Server Error`). `CallSubscenario` IS reachable through this API (confirmed via `scenarios_update` on the live agent) — exact working shape inside an inline tool's single-module `flow`: `{"module": "scenario-service:CallSubscenario", "version": 2, "parameters": {"scenario": "SCN_<scenarioId>", "shouldWaitForExecutionEnd": true}, "mapper": {}}` — note the `"SCN_"` prefix on the scenario id (a bare number or `{"id":...}` is wrong), and the tool object itself gets a sibling `"options": {"useScenarioNameAndDescription": false}`. The `mapper` can stay empty — the target scenario's declared Input Interface fields appear to get auto-wired without an explicit mapper entry (confirmed working live; the exact mechanism isn't fully understood). The target scenario still needs the same `StartSubscenario` (Input Interface) → work → `ReturnData` shape as any other callable sub-scenario. See `context/Implementation_Plan.md` Stage 3 for the full worked example (`search_catalog` calling scenario `7550090`). Needed again for `submit_lead` (Stage 5).
8. `executions_get-detail`/`show_execution_result` do NOT return per-module inputs/outputs for this project's webhook-triggered main scenario (7506207) — both return only `{"status":"SUCCESS"}` even on a successful multi-tool run, unlike a standalone Tool scenario run via `scenarios_run` (which DOES return full per-module I/O). To inspect what an inline agent tool actually received/returned in a live run, re-run the equivalent standalone orphaned Tool scenario (if one still exists) with the same input via `scenarios_run`, reason from `executions_list`'s `operations` count (each tool call adds ~1 op), or — most reliably — ask the user for a screenshot of Make's own Reasoning panel (History → execution → module → Reasoning tab), which shows tool-call token/context size and errors (e.g. `RateLimitError`, "Large output — X% of context") that the MCP execution-detail endpoints don't surface at all.

## AI boundaries

- Random car selection, quotes and lead idempotency are deterministic tools, not LLM decisions.
- The agent uses only catalog facts returned by tools.
- Never guarantee availability, final price, deposit or booking without manager confirmation.
- Answer the question first; at most one follow-up.

## Verification

Do NOT run tests or validation on your own initiative; only when the user asks: `powershell -ExecutionPolicy Bypass -File .\scripts\validate-project.ps1`.
