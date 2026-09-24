// [DEV] faq_lookup, step 2: validates the model's pick and returns approved answers verbatim.
// Inputs: content (model message content, JSON string), rows (aggregated active FAQ rows),
// language (client language from the agent: uk|ru|en). For "ru" the owner-approved answer_ru is
// returned when present, so the agent never has to translate policy text itself (gpt-4o-mini kept
// replying in the tool's language — context/Knowledge_Layer_Design.md §3.5). guidance stays Ukrainian:
// it is an instruction for the agent, not client text.
// Unknown ids are dropped; a malformed model reply degrades to "none" (agent falls back to
// "manager will clarify"), never to an invented answer.
const rows = Array.isArray(input.rows) ? input.rows : [];
const language = String(input.language || 'uk').trim().toLowerCase();
const byId = new Map(rows.filter((r) => r && r.id).map((r) => [String(r.id), r]));

let picked = [];
let reason = '';
try {
  const parsed = JSON.parse(String(input.content || '{}'));
  picked = Array.isArray(parsed.ids) ? parsed.ids.map(String) : [];
  reason = String(parsed.reason || '');
} catch (e) {
  reason = 'unparseable model reply';
}

const items = [...new Set(picked)]
  .filter((id) => byId.has(id))
  .slice(0, 2)
  .map((id) => {
    const r = byId.get(id);
    return {
      id,
      type: String(r.type || 'answer'),
      question: String(r.question || ''),
      answer: String((language === 'ru' && r.type !== 'guidance' && r.answer_ru) || r.answer || ''),
      action: String(r.action || ''),
    };
  })
  .filter((x) => x.answer);

return { match: items.length ? 'found' : 'none', language, items, reason };
