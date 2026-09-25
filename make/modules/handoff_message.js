// [DEV] handoff_to_manager: builds the text posted to the manager group when the agent calls
// request_manager. Inputs from the agent: reason, summary, client_messages, phone, chat_id (copied
// from the service line of the system prompt). username/first_name are NOT from the agent: they come
// from Telegram getChat(chat_id) in the previous module; verified = "yes" when getChat succeeded, so a
// mistyped chat_id shows up as a warning in the group instead of silently pointing at nobody.
// (A fixed CallSubscenario mapper inside an agent tool is ignored by Make — tested 2026-09-25.)
// Settings (plain fields on this module, mirrored in config/agent_config.json -> handoff):
// include_client_messages (yes|no), max_client_messages_chars — change them here, no prompt change.
// The group is shared with the legacy bot, so the header names the source.
const clean = (v) => String(v == null ? '' : v).trim();
const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

const include = clean(input.include_client_messages).toLowerCase() !== 'no';
const max = Number(input.max_client_messages_chars) > 0 ? Number(input.max_client_messages_chars) : 1500;
const verified = clean(input.verified) === 'yes';
const username = clean(input.username).replace(/^@/, '');
const chatId = clean(input.chat_id);

const telegram = verified
  ? `${username ? `@${username}` : 'без username'} | chat id: ${chatId}`
  : `⚠️ клієнта не вдалося визначити (chat id від агента: ${chatId || '—'})`;

const lines = [
  '🙋 Клієнт просить зв’язатися з менеджером (AI-агент)',
  `Клієнт: ${(verified && clean(input.first_name)) || '—'}`,
  `Telegram: ${telegram}`,
  `Телефон: ${clean(input.phone) || '—'}`,
  `Причина: ${cut(clean(input.reason), 300) || '—'}`,
  `Суть: ${cut(clean(input.summary), 800) || '—'}`,
];

let messages = clean(input.client_messages);
if (include && messages) {
  // Keep the most recent part when over the limit — the latest messages matter most.
  if (messages.length > max) messages = `…${messages.slice(messages.length - (max - 1))}`;
  lines.push('', 'Останні повідомлення клієнта:', messages);
}

return lines.join('\n');
