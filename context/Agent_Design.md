# Luxservice AI Agent — design proposal

Status: `Proposed`. Target: parity with legacy "Telegram Assistent" (6906644) on Make's new AI Agents module.

## 1. Idea

Legacy: 47 modules — Parser (LLM) → Router → Sheets → Code → Response writer (LLM) → Data Store, with many `patch-*.mjs` scripts to keep the routes consistent.

New: one agent module (`ai-local-agent:RunLocalAIAgent`) that decides which tool to call. Deterministic work (catalog query, random pick, quote, lead write) lives in **tools**; Make keeps only a thin deterministic shell around the agent.

## 2. Flow

```text
Telegram Watch Updates (message + callback_query)
  → Router
     ├─ commands (/start /reset /help /work) → deterministic reply (no LLM)
     ├─ callback_query → answerCallbackQuery (immediately), then agent
     └─ text → dedupe by update_id (Data Store)
          → Run an agent
                input:    message text (or callback data) + chat metadata
                threadId: chat.id            (built-in conversation memory)
                tools:    get_dialog_state, save_dialog_state, search_catalog,
                          calculate_rental_quote, submit_lead, faq_lookup
                output:   structured (schemas/agent_output.schema.json)
          → Telegram Send Message (reply_text + inline buttons from `buttons`)
```

Scenario must be `sequential: true` and use an instant Telegram webhook (see legacy AGENTS.md: stale state after /reset).

## 3. Tools

| Tool | Implementation | Reuses |
|---|---|---|
| `search_catalog` | Sheets filterRows → Aggregator → Code (Fisher–Yates, take 3, exclude previous) | `make/modules/random_car_selector.js`, `config/car_selection.json` |
| `get_dialog_state` / `save_dialog_state` | Data Store get / merge-update by `chat_id` | legacy state fields (`schemas/dialog_state.schema.json`) |
| `calculate_rental_quote` | Code | `rental_calculator.js`, `quote_builder.js`, `rental_period.js`, `period_parser.js` |
| `submit_lead` | Sheets addRow + Telegram to manager; idempotency key = chat_id + car + period | `application_summary.js` |
| `faq_lookup` | FAQ sheet → vector store → scenario tool with deterministic match tiers (see `context/Knowledge_Layer_Design.md`) | legacy FAQ sheet + `[DEV] LuxServis FAQ Sync` (7440290) |

Tools are built as separate scenarios with an input/output interface (or as modules attached directly to the agent — to be confirmed in the UI, see §6).

## 4. What moves where

| Legacy | New |
|---|---|
| Parser LLM (`parser.md`) | Agent reasoning + `save_dialog_state`; extraction rules move into `system.md` |
| Response writer prompts (`answer_v2`, `car_selection_response_v2`) | Agent final answer, constrained by structured output |
| BasicRouter branches by intent | Agent tool choice |
| Data Store state (`expected_field`, `flow_stage`, …) | Kept, but via tools; agent thread history is only a supplement |
| Inline buttons from Code #56 | `search_catalog` returns buttons → agent copies into `buttons` |

## 5. Guardrails (must carry over)

- Facts only from tool results; agent may not invent cars/prices.
- `selected_car_name` set only on explicit choice; date/contacts never select a car.
- No availability/price/booking guarantees without manager confirmation.
- Lead submit is idempotent; hard validation of required fields **inside the tool**, not just in the prompt.
- Fallback: if the agent errors or returns empty `reply_text`, send a safe canned message and notify the manager.
- Hard-coded manager chat IDs go into protected config (not the prompt).

## 6. Open questions (need your decision / UI check)

1. **LLM connection** for the agent: OpenAI, Anthropic or other? (module requires `makeConnectionId`; none exists on the scenario yet). Suggest Claude Sonnet or GPT-class model with tool calling.
2. **Telegram trigger**: the scenario has a Placeholder; add `Watch Updates` with a new DEV bot/webhook (do not reuse the legacy DEV bot at the same time).
3. Whether tools can be attached as scenarios via the API (`tools_create` exists in Make MCP) or must be configured in the UI. Verify on the first tool.
4. Data Store/Sheets for DEV: reuse legacy DEV sheet copy, or new ones?
5. Multi-language behaviour parity (uk/ru/en) — confirm all three are required.

## 7. Phases

1. **MVP**: Telegram trigger → agent (no tools) → reply. Confirms connection, threadId memory, structured output.
2. **Catalog**: `search_catalog` tool + buttons; compare against legacy on `tests/fixtures/car_candidates.txt`.
3. **State + quote**: state tools, `calculate_rental_quote`.
4. **Lead**: `submit_lead` with idempotency, manager notification.
5. **FAQ/RAG**, then side-by-side evaluation with `tests/fixtures/rag_evaluation_cases.json` against legacy.

## 8. Risks

- LLM cost/latency per turn is higher than the legacy parser+writer pair (multi-step tool loop; limit `recursionLimit`).
- Non-determinism in tool choice → mitigate with narrow tool descriptions, structured output, and validation inside tools.
- Agent module output is only in Make; keep blueprint exports in Git after each DEV change.
