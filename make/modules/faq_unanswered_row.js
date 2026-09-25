// [DEV] faq_lookup: builds the Sheets API values:append body for the "Unanswered" tab when the
// matcher found no FAQ entry. Inputs: query, language, reason. JSON.stringify keeps quotes/newlines
// in the client's question from breaking the request body. No chat id or phone — question text only.
const now = new Date();
const pad = (n) => String(n).padStart(2, '0');
const ts = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())} ${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())} UTC`;
return JSON.stringify({
  values: [[ts, String(input.query || ''), String(input.language || ''), String(input.reason || ''), 'new']],
});
