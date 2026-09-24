// [DEV] FAQ Sync: builds the JSON body for POST /v1/vector_stores/{id}/files.
// Only question + aliases are embedded (the uploaded file); the approved answer and routing
// fields travel as file attributes, so long answers don't skew retrieval and come back verbatim.
// OpenAI limits: 16 attributes per file, 512 characters per string value.
const MAX = 512;
const attributes = {
  faq_id: String(input.id || ''),
  type: String(input.type || 'answer'),
  question: String(input.question || ''),
  answer: String(input.answer || ''),
  action: String(input.action || ''),
  topic: String(input.topic || ''),
};
for (const [k, v] of Object.entries(attributes)) {
  if (v.length > MAX) throw new Error(`FAQ ${attributes.faq_id}: ${k} is ${v.length} chars, max ${MAX} — shorten it in the sheet`);
}
if (!attributes.faq_id || !attributes.answer) throw new Error('FAQ row without id or answer');
return JSON.stringify({ file_id: String(input.file_id), attributes });
