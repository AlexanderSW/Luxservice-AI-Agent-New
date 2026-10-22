// Builds the car card sent when a client taps a car button (scenario [DEV] car_details, module 4).
// Runs with NO LLM in the loop: the tap arrives as callback_data "car:<name>", the main scenario
// routes it straight here, so the answer costs one Sheets lookup instead of a full agent round-trip.
// Input: rows (aggregated filterRows output), car_name (what the button carried), language.
// Returns { text, reply_markup, found, car_name, row_number } -> read as 4.result.text (AGENTS.md p.19).
// row_number is what makes the tap safe for pricing: the main scenario stores it in the dialogue
// state, so calculate_rental_quote gets the row of the car the client actually tapped instead of a
// stale row_number the model remembered from an earlier list (owner-reported wrong-car quote, 2026-10-01).
// No IML tokens (double curly braces) anywhere in this file, comments included (AGENTS.md p.24).

const LABELS = {
  uk: { seats: 'місць', price: 'Ціна від', deposit: 'Застава', photo: 'Фото', page: 'Сторінка авто', longTerm: '(при оренді від 30 діб)', driverOnly: '(лише з водієм, від 3 год)',
        ask: 'На які дати потрібне авто?', miss: 'Не вдалося відкрити картку цього авто. Напишіть назву — підберу варіанти.' },
  ru: { seats: 'мест', price: 'Цена от', deposit: 'Залог', photo: 'Фото', page: 'Страница авто', longTerm: '(при аренде от 30 суток)', driverOnly: '(только с водителем, от 3 ч)',
        ask: 'На какие даты нужно авто?', miss: 'Не удалось открыть карточку этого авто. Напишите название — подберу варианты.' },
  en: { seats: 'seats', price: 'From', deposit: 'Deposit', photo: 'Photo', page: 'Car page', longTerm: '(for rentals of 30+ days)', driverOnly: '(chauffeur only, from 3 h)',
        ask: 'What dates do you need the car for?', miss: 'Could not open this car. Send the model name and I will look it up.' },
};

const GEARBOX = {
  uk: { auto: 'автомат', manual: 'механіка' },
  ru: { auto: 'автомат', manual: 'механика' },
  en: { auto: 'automatic', manual: 'manual' },
};

function text(value) {
  return value === null || value === undefined ? '' : String(value).trim();
}

function isUrl(value) {
  const v = text(value);
  return v.startsWith('http://') || v.startsWith('https://');
}

function normalize(value) {
  return text(value).toLowerCase().split(' ').join('').split('-').join('');
}

// Column V already carries its own unit on some rows ("135000 грн."), so only add one when missing.
function withCurrency(value) {
  const v = text(value);
  const low = v.toLowerCase();
  if (!v || low.indexOf('грн') >= 0 || low.indexOf('uah') >= 0) return v;
  return v + ' грн';
}

// "13 500 грн./доба" -> 13500. Regex-free: digits only, spaces treated as thousand separators,
// anything else ends the number. Decimals are not used in this catalog.
function numeric(value) {
  let out = '';
  for (const ch of text(value)) {
    if (ch >= '0' && ch <= '9') out += ch;
    else if (ch === ' ' || ch === ' ' || ch === ' ') continue;
    else if (out) break;
  }
  return out ? Number(out) : null;
}

// Column D holds short codes on most rows; spell them out in the client's language.
function gearbox(value, code) {
  const v = text(value);
  const low = v.toLowerCase();
  if (low === 'at' || low === 'а' || low === 'a') return GEARBOX[code].auto;
  if (low === 'mt' || low === 'м' || low === 'm') return GEARBOX[code].manual;
  return v;
}

const lang = LABELS[text(input.language).toLowerCase()] ? text(input.language).toLowerCase() : 'uk';
const L = LABELS[lang];
const wanted = text(input.car_name);
const rows = Array.isArray(input.rows) ? input.rows : [];

// filterRows matches by substring, so several rows can come back - prefer an exact name match.
// A row with no row_number is the empty-match placeholder the aggregator always emits (AGENTS.md p.20).
const real = rows.filter(function (row) {
  return row && text(row.row_number) !== '' && text(row.name) !== '';
});
let car = real.filter(function (row) {
  return normalize(row.name) === normalize(wanted);
})[0];
if (!car) {
  car = real.filter(function (row) {
    return normalize(row.name).indexOf(normalize(wanted)) >= 0 || normalize(wanted).indexOf(normalize(row.name)) >= 0;
  })[0];
}
if (!car) car = real[0];

if (!car) {
  return { text: L.miss, reply_markup: JSON.stringify({ inline_keyboard: [] }), found: 'no', car_name: wanted, row_number: '' };
}

const lines = [text(car.name)];

const spec = [];
if (text(car.seats)) spec.push(text(car.seats) + ' ' + L.seats);
if (text(car.transmission)) spec.push(gearbox(car.transmission, lang));
if (spec.length) lines.push(spec.join(' · '));

// Column F ("Ціна від") is the cheapest tier, which on this sheet is the 30+ day rate. Saying only
// "from X" and then quoting a much higher short-term rate reads as a bait price (owner, 2026-10-01),
// so the qualifier is added - but ONLY on rows where F really equals the 30+ rate.
// Chauffeur-only rows are priced per kilometre and have no daily tariff at all, so the client
// has to see that condition here as well as in the list - this is the screen they decide on.
if (text(car.price)) {
  const perKm = text(car.price).toLowerCase().indexOf('/км') >= 0;
  const longTerm = !perKm && numeric(car.rate_30_plus) !== null && numeric(car.price) === numeric(car.rate_30_plus);
  let priceLine = L.price + ' ' + text(car.price);
  if (longTerm) priceLine += ' ' + L.longTerm;
  if (perKm) priceLine += ' ' + L.driverOnly;
  lines.push(priceLine);
}
if (text(car.deposit)) lines.push(L.deposit + ' ' + withCurrency(car.deposit));
lines.push('');
lines.push(L.ask);

const rowsOut = [];
if (isUrl(car.photo_url)) rowsOut.push([{ text: L.photo, url: text(car.photo_url) }]);
if (isUrl(car.car_url)) rowsOut.push([{ text: L.page, url: text(car.car_url) }]);

return {
  text: lines.join('\n'),
  reply_markup: JSON.stringify({ inline_keyboard: rowsOut }),
  found: 'yes',
  car_name: text(car.name),
  row_number: text(car.row_number),
};
