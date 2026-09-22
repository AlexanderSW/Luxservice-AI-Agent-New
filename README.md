# Luxservice AI Agent (new)

Тестовий Telegram AI-агент LuxServis на новому функціоналі Make **AI Agents** (сценарій `[DEV] Luxservice AI Agent`, ID 7506207).

Мета — відтворити "Telegram Assistent" (ID 6906644), замінивши ланцюжок Parser → Router → Response-writer на одного агента з інструментами.

- Дизайн: [context/Agent_Design.md](context/Agent_Design.md)
- Конфіг агента: [config/agent_config.json](config/agent_config.json)
- Системний промпт: [prompts/agent/system.md](prompts/agent/system.md)
- Стара логіка (референс): `make/reference/`, `context/Legacy_Telegram_Assistant_Architecture.md`

Статус: скелет. У Make зараз лише порожній модуль "Run an agent" без підключення до LLM.
