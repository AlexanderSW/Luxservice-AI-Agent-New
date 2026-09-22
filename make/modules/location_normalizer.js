const OFFICE_ADDRESS = "вул. Новокостянтинівська, 4а";

const clean = (value) => String(value ?? "").replace(/\s+/gu, " ").trim();
const normalize = (value) => clean(value)
  .toLocaleLowerCase("uk-UA")
  .replace(/[«»"'’`.,!?;:()]/gu, "")
  .replace(/\s+/gu, " ")
  .trim();

const genericOfficePhrases = new Set([
  "офіс",
  "офис",
  "наш офіс",
  "наш офис",
  "в офісі",
  "в офисе",
  "у вас в офісі",
  "у вас в офисе",
  "у вашому офісі",
  "в вашем офисе",
  "ваш офіс",
  "ваш офис"
].map(normalize));

const currentMessage = clean(input.current_message);
const parsedPickup = clean(input.parsed_pickup_location);
const previousRaw = clean(input.previous_pickup_location);
const previousPickup = genericOfficePhrases.has(normalize(previousRaw))
  ? OFFICE_ADDRESS
  : previousRaw;
const messageHasOffice = /офіс|офис|office/iu.test(currentMessage);
const messageRejectsOffice = /(?:не|ні|нет|not)[^,.!?]{0,24}(?:офіс|офис|office)/iu.test(currentMessage);
const parsedIsGenericOffice = genericOfficePhrases.has(normalize(parsedPickup));

let pickupLocation = previousPickup;
let source = previousPickup ? "previous" : "empty";

if (parsedPickup && !parsedIsGenericOffice) {
  pickupLocation = parsedPickup;
  source = "parsed_explicit";
} else if (messageHasOffice && !messageRejectsOffice) {
  pickupLocation = OFFICE_ADDRESS;
  source = "office_normalized";
} else if (parsedIsGenericOffice && !messageHasOffice) {
  pickupLocation = previousPickup;
  source = "rejected_parser_only_office";
}

// Детермінований захист: коротка адреса, надіслана у відповідь на питання про місце подачі,
// не має губитися, навіть якщо парсер повернув pickup_location = null.
const addressKeywordTokens = new Set(["вул", "ул", "пл", "тц", "трц", "жк", "st", "ave"]);
const addressKeywordPrefixes = [
  "вулиц", "просп", "пров", "бульв", "площ", "шосе", "набереж", "метро", "готел", "аеропорт",
  "вокзал", "станці", "біля", "район", "улиц", "переул", "бульвар", "площад", "шоссе", "отел",
  "аэропорт", "street", "avenue", "airport", "hotel", "near"
];
const blockedIntents = new Set([
  "price_question", "conditions_question", "manager_request", "lead_edit_request",
  "lead_confirmation", "recommendation_choice", "car_selection_request", "reset_request"
]);
const looksLikeAddress = (text) => {
  const lowered = text.toLocaleLowerCase("uk-UA");
  if (lowered.length < 4 || lowered.length > 120) return false;
  if ((lowered.match(/[a-zа-яіїєґё]/gu) || []).length < 3) return false;
  if (lowered.includes("?")) return false;
  if (/\d[\d\s()+-]{7,}\d/u.test(lowered)) return false;
  if (/\d{1,2}:\d{2}/u.test(lowered)) return false;
  if (/(?:^|\s)\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?(?:\s|$)/u.test(lowered)) return false;
  if (/діб|доб|днів|дні|дня|день|тижн|год|хвил|ранку|вечора|сутк|недел|неделю/u.test(lowered)) return false;
  const words = lowered.split(/[^a-zа-яіїєґё0-9']+/u).filter(Boolean);
  if (words.some((word) => addressKeywordTokens.has(word) || addressKeywordPrefixes.some((prefix) => word.startsWith(prefix)))) return true;
  return /[a-zа-яіїєґё]{3,}\s*[,.]?\s*\d{1,4}\s*[a-zа-яіїєґё]?(?:\s|,|$)/u.test(lowered);
};
const parsedOtherFields = [
  input.parsed_rental_date, input.parsed_rental_time, input.parsed_rental_duration,
  input.parsed_client_phone, input.parsed_client_name
].some((value) => clean(value) !== "" && clean(value).toLowerCase() !== "null");

if (
  !pickupLocation &&
  clean(input.previous_expected_field) === "pickup_location" &&
  !blockedIntents.has(clean(input.parsed_intent)) &&
  !parsedOtherFields &&
  !messageHasOffice &&
  looksLikeAddress(currentMessage)
) {
  pickupLocation = currentMessage.replace(/[.!\s]+$/u, "");
  source = "expected_field_capture";
}

return {
  pickup_location: pickupLocation,
  office_address: OFFICE_ADDRESS,
  source
};
