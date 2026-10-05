// [DEV] confirm_booking: looks up the existing lead by lead_key (chat_id|car_name|period)
// and decides whether there is something to confirm.
// AGENTS.md 20: BasicAggregator on zero feeder matches still emits a length-1 array of
// nulls, not an empty array -- existence is keyed on row_number, which is only non-null
// for a real matched row.
const clean = (value) => String(value ?? "").trim();

const chatId = clean(input.chat_id);
const carName = clean(input.car_name);
const period = clean(input.period);

const leadKey = `${chatId}|${carName}|${period}`;

// Deterministic guard: the model repeatedly confirmed bookings the client never agreed to,
// so the go-ahead is verified here against the client's own verbatim words, not trusted
// to the prompt. Simply naming a car, dates or a phone number is NOT a confirmation.
// Since 2026-10-05 the main scenario appends a language directive to the client's message when
// the client picked a language with a button, marked with SERVICE_MARK. The prompt tells the
// model not to copy it into client_confirmation, but a booking is irreversible, so the marker is
// cut here instead of trusted to the model: otherwise a bare "так" would arrive as
// "так [[service]] ..." and SHORT_YES (an EXACT match) would silently reject a real go-ahead.
const SERVICE_MARK = "[[service]]";
const rawSaid = clean(input.client_confirmation);
const markAt = rawSaid.indexOf(SERVICE_MARK);
const saidSource = markAt >= 0 ? rawSaid.slice(0, markAt) : rawSaid;

const said = saidSource.toLowerCase().replace(/[!.,;:()\[\]"']/g, " ").replace(/\s+/g, " ").trim();

const PHRASES = [
  "підтверджу", "пiдтверджу", "подтвержд",
  "бронюйте", "бронируйте", "забронюйте", "забронируйте", "бронюємо", "бронируем",
  "оформлюємо", "оформляємо", "оформляем", "оформляйте", "оформлюйте", "оформите", "оформіть",
  "беру це", "беру цю", "беру этот", "беру эту", "беру авто", "беру машину",
  "згоден", "згодна", "согласен", "согласна",
  "confirm", "book it"
];
const SHORT_YES = [
  "так", "да", "ок", "ok", "okay", "yes", "добре", "хорошо", "давайте", "давай",
  "так добре", "да хорошо", "так давайте", "да давайте", "beru", "беру"
];

const confirmed = said.length > 0 && (PHRASES.some((p) => said.includes(p)) || SHORT_YES.includes(said));

if (!confirmed) {
  return { status: "not_confirmed", row_number: null, lead_key: leadKey, client_name: "", client_phone: "" };
}

const existingCandidate = (Array.isArray(input.existing) ? input.existing : [])[0] || null;
const existing = existingCandidate && existingCandidate.row_number != null ? existingCandidate : null;

if (!existing) {
  return { status: "no_lead", row_number: null, lead_key: leadKey, client_name: "", client_phone: "" };
}

const who = { client_name: clean(existing.client_name), client_phone: clean(existing.client_phone) };

if (clean(existing.lead_status) === "booked") {
  return Object.assign({ status: "already_booked", row_number: existing.row_number, lead_key: leadKey }, who);
}

return Object.assign({ status: "found", row_number: existing.row_number, lead_key: leadKey }, who);
