// Formats the agent's structured answer for Telegram (main scenario 7506207, module 20).
// Three jobs, all deterministic on purpose (AGENTS.md p.22 - gpt-4o-mini ignores prompt-only rules):
//   1. strips the Markdown the model keeps emitting; SendReplyMessage(13) has no parse_mode,
//      so "**Audi Q7**" reaches the client as raw asterisks.
//   2. builds the car-choice inline keyboard by PARSING the car lines the model already wrote
//      ("N. Name - price, X seats", prompt rule 8). A prompt rule asking the model to fill a
//      buttons array was tried first and ignored on the very first harness run, so the buttons
//      are derived from the reply text instead of trusted to the model.
//   3. tags each car button with callback_data "car:<name>" so the main scenario can route the tap
//      to the deterministic car-card branch (no LLM), and appends an "other options" button whose
//      callback_data is the literal other_options, which the agent handles as a normal message.
// Returns { text, reply_markup, button_count } -> read downstream as 20.result.text with double braces (AGENTS.md p.19).
// No IML tokens (double curly braces) anywhere in this file, not even in comments:
// Make resolves them inside codeEditorJavascript and a self-reference breaks scenario init.
// Deliberately regex-free: this source is pushed inside a JSON blueprint, where every backslash
// is one more chance to corrupt a live scenario by hand (AGENTS.md p.9).

const MAX_CAR_BUTTONS = 4;
const CAR_PREFIX = 'car:'; // routed by a filter in the main scenario - keep in sync with it
const CALLBACK_BYTE_LIMIT = 64; // Telegram's hard limit on callback_data
const LABEL_CHAR_LIMIT = 48;
const MARKERS = ['```', '**', '__', '`', '*'];
const DASHES = [' — ', ' – ', ' - '];
const PRICE_MARKERS = ['грн', 'uah', 'грив', '$', '€'];
const MORE_LABELS = { uk: 'Інші варіанти', ru: 'Другие варианты', en: 'More options' };

function stripMarkdown(raw) {
  let text = String(raw === null || raw === undefined ? '' : raw);
  for (const marker of MARKERS) {
    text = text.split(marker).join('');
  }
  const lines = text.split('\n').map(function (line) {
    let out = line;
    while (out.startsWith('#')) out = out.slice(1);
    if (out !== line) out = out.trimStart();
    return out.trimEnd();
  });
  return lines.join('\n').trim();
}

function collapseSpaces(value) {
  let out = String(value).split('\n').join(' ').split('\t').join(' ');
  while (out.indexOf('  ') >= 0) out = out.split('  ').join(' ');
  return out.trim();
}

function byteLength(value) {
  let bytes = 0;
  for (const ch of String(value)) {
    const code = ch.codePointAt(0);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code < 0x10000) bytes += 3;
    else bytes += 4;
  }
  return bytes;
}

function clampBytes(value, limit) {
  let out = '';
  for (const ch of String(value)) {
    if (byteLength(out + ch) > limit) break;
    out += ch;
  }
  return out;
}

// "2. Toyota Land Cruiser Prado 250 - 5400 grn./day, 5 seats" -> "Toyota Land Cruiser Prado 250".
// Requires the numbered prefix, a dash and a price marker in the tail, so a numbered FAQ answer
// does not turn into car buttons.
function carNameFromLine(line) {
  const text = line.trim();
  if (text.length < 6) return '';
  if (text[0] < '1' || text[0] > '9' || text[1] !== '.') return '';
  const rest = text.slice(2).trim();
  let cut = -1;
  let used = '';
  for (const dash of DASHES) {
    const at = rest.indexOf(dash);
    if (at > 0 && (cut === -1 || at < cut)) {
      cut = at;
      used = dash;
    }
  }
  if (cut <= 0) return '';
  const name = collapseSpaces(rest.slice(0, cut));
  const tail = rest.slice(cut + used.length).toLowerCase();
  const priced = PRICE_MARKERS.some(function (marker) {
    return tail.indexOf(marker) >= 0;
  });
  if (!name || !priced) return '';
  return name;
}

function buttonsFromModel(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  for (const button of list) {
    if (!button || typeof button !== 'object') continue;
    const label = collapseSpaces(stripMarkdown(button.text)).slice(0, LABEL_CHAR_LIMIT);
    const value = button.callback_data === null || button.callback_data === undefined ? '' : button.callback_data;
    const data = clampBytes(String(value).trim(), CALLBACK_BYTE_LIMIT);
    if (!label || !data) continue;
    out.push({ text: label, callback_data: data });
  }
  return out;
}

function buttonsFromText(text, language) {
  const cars = [];
  for (const line of text.split('\n')) {
    const name = carNameFromLine(line);
    if (!name) continue;
    cars.push({ text: name.slice(0, LABEL_CHAR_LIMIT), callback_data: clampBytes(CAR_PREFIX + name, CALLBACK_BYTE_LIMIT) });
    if (cars.length >= MAX_CAR_BUTTONS) break;
  }
  if (!cars.length) return [];
  const lang = String(language || '').toLowerCase();
  const more = MORE_LABELS[lang] || MORE_LABELS.uk;
  cars.push({ text: more, callback_data: 'other_options' });
  return cars;
}

const cleanText = stripMarkdown(input.reply_text);
const fromModel = buttonsFromModel(input.buttons);
const chosen = fromModel.length ? fromModel : buttonsFromText(cleanText, input.language);

const rows = [];
const seen = new Set();
for (const button of chosen) {
  const key = button.callback_data.toLowerCase();
  if (seen.has(key)) continue;
  seen.add(key);
  rows.push([button]); // one button per row - reads better on a phone
}

// An empty inline_keyboard is valid and invisible (verified live), so the mapper needs no branch.
return {
  text: cleanText,
  reply_markup: JSON.stringify({ inline_keyboard: rows }),
  button_count: rows.length,
};
