/*__PERIOD_PARSER__*/

const SKIP_MARK = "уточнить менеджер";
const skipPattern = /не знаю|не визнач|не вирішив|пізніше|поки не|менеджер|не решил|позже|don'?t know|not sure|later/iu;

const message = clean(input.current_message);
const expectedNow = clean(input.previous_expected_field) === "rental_duration";
const previousDuration = clean(input.previous_rental_duration);
const canDays = (days) => days != null && days >= 1 && days <= 365;
const daysToDuration = (days) => ({ quantity: days, unit: "day" });

let duration = null;
let source = "";
const take = (value, label) => {
  if (!duration && value) {
    duration = value;
    source = label;
  }
};
// Збережене значення довіряємо лише у форматі, який записує цей модуль («8 діб», «3 год»).
const canonicalDuration = /^\d+(?:\.\d+)? (?:доба|доби|діб|год)$/u;

// 1. Дані з поточного повідомлення клієнта мають пріоритет. Значення rental_duration від парсера ігноруємо:
//    LLM може вигадати строк, якого клієнт не називав.
const currentDays = periodDaysFromDates(clean(input.parsed_rental_date), input.now_iso);
take(canDays(currentDays) ? daysToDuration(currentDays) : null, "current_dates");
take(durationFromMessage(message), "current_message");
if (!duration && expectedNow) {
  const direct = durationFromText(message);
  take(direct || (/^\d{1,3}$/u.test(message) && Number(message) > 0 ? daysToDuration(Number(message)) : null), "answer_to_question");
}
// 2. Далі те, що вже збережено. Нова дата поза підсумком заявки починає нову оренду: старий строк не переносимо.
const normalizeDate = (value) => clean(value).toLocaleLowerCase("uk-UA").replace(/\s+/gu, " ");
const newDateStarted = normalizeDate(input.parsed_rental_date) !== "" &&
  normalizeDate(input.parsed_rental_date) !== normalizeDate(input.previous_rental_date) &&
  clean(input.previous_flow_stage) !== "awaiting_confirmation";
if (!newDateStarted) {
  take(canonicalDuration.test(previousDuration) ? durationFromText(previousDuration) : null, "stored_duration");
  const storedDays = periodDaysFromDates(clean(input.previous_rental_date), input.now_iso);
  take(canDays(storedDays) ? daysToDuration(storedDays) : null, "stored_dates");
}

const dayWord = (n) => {
  if (!Number.isInteger(n)) return "діб";
  const last = n % 10;
  const lastTwo = n % 100;
  if (last === 1 && lastTwo !== 11) return "доба";
  if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) return "доби";
  return "діб";
};
const format = (value) => `${value.quantity} ${value.unit === "hour" ? "год" : dayWord(value.quantity)}`;
let periodKnown = "no";
let rentalDuration = "";

if (duration) {
  periodKnown = "yes";
  rentalDuration = format(duration);
} else if ((previousDuration === SKIP_MARK && !newDateStarted) || (expectedNow && skipPattern.test(message))) {
  periodKnown = "skipped";
  rentalDuration = SKIP_MARK;
}

return { rental_duration: rentalDuration, period_known: periodKnown, source: source || periodKnown };
