const calculateRental = (input) => {
/*__RENTAL_CALCULATOR__*/
};

/*__PERIOD_PARSER__*/

const language = ["uk", "ru", "en"].includes(clean(input.language).toLowerCase())
  ? clean(input.language).toLowerCase()
  : "uk";

const noQuote = (reason) => ({ status: "skipped", reason, quote_text: "", quote_json: "null" });

const fromDates = periodDaysFromDates(clean(input.rental_date), input.now_iso);
const fromDuration = durationFromText(input.rental_duration);
const period = fromDates != null && fromDates >= 1 && fromDates <= 365
  ? { quantity: fromDates, unit: "day" }
  : fromDuration;

if (!clean(input.car_name)) return noQuote("no_car");
if (!period) return noQuote("no_period");

const request = {
  car_name: clean(input.car_name),
  stated_quantity: period.quantity,
  stated_unit: period.unit,
  language,
  currency: "UAH"
};
const carRow = {
  car_name: clean(input.car_name),
  minimum_days: input.minimum_days,
  rate_1_3: input.rate_1_3,
  rate_4_12: input.rate_4_12,
  rate_13_29: input.rate_13_29,
  rate_30_plus: input.rate_30_plus,
  deposit: input.deposit
};

let result;
try {
  result = calculateRental({ request_json: JSON.stringify(request), car_catalog: [carRow], services_catalog: [] });
} catch (_) {
  return noQuote("calculator_error");
}
if (result.status !== "calculated") return noQuote("calculator_blocked");
return {
  status: "calculated",
  reason: "",
  quote_text: result.offer_text,
  quote_json: result.quote_json
};
