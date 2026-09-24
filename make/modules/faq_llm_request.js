// [DEV] faq_lookup, step 1: builds the /v1/chat/completions body that asks a small model which
// FAQ entry (if any) the client's question is actually asking. Inputs: rows (aggregated active FAQ
// rows: {id, question, aliases}), query. Only ids come back from the model — the answer text is
// always taken verbatim from the sheet by faq_llm_pick.js, so the model never writes policy text.
// Why not vector search: context/Knowledge_Layer_Design.md §3.4 (scores drift, off-topic ≈ on-topic).
const rows = Array.isArray(input.rows) ? input.rows : [];
const query = String(input.query || '').trim();

const index = rows
  .filter((r) => r && r.id && r.question)
  .map((r) => `${r.id} | ${r.question} | ${r.aliases || ''}`)
  .join('\n');

const system = [
  'You match a car-rental client\'s question to entries of an approved FAQ.',
  'Each FAQ line is: id | canonical question | example phrasings (Ukrainian and Russian).',
  'The client question may be Ukrainian, Russian or English, informal, with typos.',
  'Return JSON {"ids": [...], "reason": "<max 12 words>"}: at most 2 ids, best first, of entries that answer what the client is actually asking (same subject AND same intent).',
  'A merely similar topic is NOT a match: towing a trailer is not "additional driver", repairing private cars is not "vehicle damage", weather is nothing. If no entry answers the question, return {"ids": [], "reason": "..."}.',
  'Never invent ids.',
].join('\n');

return JSON.stringify({
  model: 'gpt-4o-mini',
  temperature: 0,
  max_tokens: 80,
  response_format: { type: 'json_object' },
  messages: [
    { role: 'system', content: system },
    { role: 'user', content: `FAQ:\n${index}\n\nClient question: ${query}` },
  ],
});
