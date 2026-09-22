# AGENTS.md — Luxservice AI Agent (new Make "AI Agents")

## Purpose

Local source of truth for the Telegram assistant rebuilt on Make's new **AI Agents** feature (`ai-local-agent:RunLocalAIAgent`). Functional parity target: legacy scenario "Telegram Assistent". Legacy project (read-only reference): `..\AI_agent`.

## Environments

- DEV: `[DEV] Luxservice AI Agent`, Make scenario ID `7506207`, team `1769441`, org `7767488`, zone `eu1.make.com`.
- Legacy reference: `[DEV] Telegram Assistent`, ID `6906644`. Never modify legacy STAGE `5952750` or PROD `6749835` from this project.
- DEV Telegram bot: `@LuxserviceNew_bot` (dedicated, separate from the legacy DEV bot). Token lives only in local `.env` (`TELEGRAM_DEV_BOT_TOKEN`, gitignored) — never commit it or paste it into any tracked file.
- Data Store / Google Sheets for DEV: reuse the same legacy DEV sheets/stores (owner decision, 2026-09-22) — no new copies for now.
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

## Make safety

1. Inspect the live DEV blueprint before any edit; save a full backup to `make/DEV/backups/` first.
2. Preserve connections and webhook references. One focused change at a time.
3. Do not expose webhook URLs, tokens, API keys or real client data.
4. Telegram webhook scenarios use immediate scheduling.

## AI boundaries

- Random car selection, quotes and lead idempotency are deterministic tools, not LLM decisions.
- The agent uses only catalog facts returned by tools.
- Never guarantee availability, final price, deposit or booking without manager confirmation.
- Answer the question first; at most one follow-up.

## Verification

Do NOT run tests or validation on your own initiative; only when the user asks: `powershell -ExecutionPolicy Bypass -File .\scripts\validate-project.ps1`.
