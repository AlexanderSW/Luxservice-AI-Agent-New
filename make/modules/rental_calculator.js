const parseJson = (value, fallback) => {
  if (value == null || value === "") return fallback;
  if (typeof value === "object") return value;
  try {
    return JSON.parse(String(value));
  } catch (_) {
    return fallback;
  }
};

const request = parseJson(input.request_json, null);
const carCatalog = Array.isArray(input.car_catalog) ? input.car_catalog : [];
const servicesCatalog = Array.isArray(input.services_catalog) ? input.services_catalog : [];
const errors = [];
const warnings = [];

const clean = (value) => String(value ?? "").trim();
const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const finiteNumber = (value) => {
  if (value === null || value === undefined || clean(value) === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};
const moneyNumber = (value) => {
  const direct = finiteNumber(value);
  if (direct != null) return direct;
  const text = clean(value).replace(/\u00a0/gu, " ");
  const match = text.match(/^(-?\d[\d ]*(?:[.,]\d+)?)\s*(?:грн\.?(?:\s*\/\s*доба)?|UAH|₴)?$/iu);
  if (!match) return null;
  const number = Number(match[1].replace(/\s/gu, "").replace(",", "."));
  return Number.isFinite(number) ? number : null;
};
const minimumDaysNumber = (value) => {
  if (value === null || value === undefined || clean(value) === "") return 1;
  const direct = finiteNumber(value);
  if (direct != null) return Number.isSafeInteger(direct) ? direct : null;
  const match = clean(value).match(/^(\d+)\s*(?:доба|доби|діб|day|days)(?:\s|;|$)/iu);
  return match ? Number(match[1]) : null;
};
const addError = (field, message) => errors.push({ field, message });
const addWarning = (code, message) => warnings.push({ code, message });

if (!request || typeof request !== "object" || Array.isArray(request)) {
  addError("request_json", "Передайте валідний JSON-об’єкт запиту.");
}

const normalizedKey = (value) => clean(value).toLocaleLowerCase("uk-UA");
const isActive = (value) => value === true || ["true", "1", "так", "yes"].includes(normalizedKey(value));

const data = request && typeof request === "object" && !Array.isArray(request) ? { ...request } : {};
const carRows = carCatalog.filter((row) => row && typeof row === "object" && !Array.isArray(row));
const hasExplicitPricing = data.rates && typeof data.rates === "object";
if (carRows.length > 0 && !clean(data.car_name) && !hasExplicitPricing) {
  addError("car_name", "Вкажіть точну назву автомобіля для пошуку тарифів у каталозі.");
}
if (carRows.length > 0 && clean(data.car_name)) {
  const matches = carRows.filter((row) => normalizedKey(row.car_name) === normalizedKey(data.car_name));
  if (matches.length === 0) {
    addError("car_name", "Автомобіль з такою точною назвою не знайдено в каталозі.");
  } else if (matches.length > 1) {
    addError("car_name", "У каталозі знайдено кілька автомобілів з однаковою назвою. Потрібне уточнення менеджера.");
  } else {
    const car = matches[0];
    data.car_name = clean(car.car_name);
    data.minimum_days = car.minimum_days;
    data.rates = {
      "1_3": car.rate_1_3,
      "4_12": car.rate_4_12,
      "13_29": car.rate_13_29,
      "30_plus": car.rate_30_plus
    };
    data.deposit = car.deposit;
    data.pricing_version = clean(data.pricing_version) || "google-sheet:Авто LuxServis";
    if (!clean(data.pricing_mode)) {
      const hasDailyRate = Object.values(data.rates).some((value) => clean(value) !== "");
      data.pricing_mode = hasDailyRate ? "per_day" : "per_km_with_driver";
    }
  }
}

const serviceRows = servicesCatalog.filter((row) => row && typeof row === "object" && !Array.isArray(row));
if (data.services != null) {
  if (!Array.isArray(data.services)) {
    addError("services", "services має бути масивом вибраних послуг.");
  } else if (serviceRows.length === 0) {
    addError("services", "Каталог Rental services недоступний або порожній.");
  } else {
    const servicesByCode = new Map();
    serviceRows.forEach((row) => {
      const code = normalizedKey(row.code);
      if (!code) return;
      if (servicesByCode.has(code)) {
        addError("services_catalog.code", `У каталозі дублюється код послуги ${clean(row.code)}.`);
        return;
      }
      servicesByCode.set(code, row);
    });
    const delivery = [];
    const extras = [];
    data.services.forEach((selection, index) => {
      const item = typeof selection === "string" ? { code: selection } : selection;
      const path = `services[${index}]`;
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        addError(path, "Вибрана послуга має бути кодом або об’єктом.");
        return;
      }
      const row = servicesByCode.get(normalizedKey(item.code));
      if (!row) {
        addError(`${path}.code`, `Послугу ${clean(item.code) || "(порожньо)"} не знайдено в каталозі.`);
        return;
      }
      if (!isActive(row.active)) {
        addError(`${path}.code`, `Послуга ${clean(row.code)} зараз неактивна.`);
        return;
      }
      const category = normalizedKey(row.category);
      if (!["delivery", "extra"].includes(category)) {
        addError("services_catalog.category", `Для послуги ${clean(row.code)} вкажіть category delivery або extra.`);
        return;
      }
      const charge = {
        code: clean(row.code),
        label: clean(row.name || row.code),
        pricing_unit: normalizedKey(row.pricing_unit),
        unit_price: row.price,
        quantity: item.quantity == null ? 1 : item.quantity
      };
      if (item.billable_units != null) charge.billable_units = item.billable_units;
      (category === "delivery" ? delivery : extras).push(charge);
    });
    data.delivery = delivery;
    data.extras = extras;
  }
}

const currency = clean(data.currency || "UAH").toUpperCase();
const pricingMode = clean(data.pricing_mode || "per_day").toLowerCase();
const language = ["uk", "ru", "en"].includes(clean(data.language).toLowerCase())
  ? clean(data.language).toLowerCase()
  : "uk";
const minimumDays = minimumDaysNumber(data.minimum_days);

if (currency !== "UAH") addError("currency", "Перша версія калькулятора підтримує лише UAH.");
if (pricingMode !== "per_day") {
  addError(
    "pricing_mode",
    "Добовий Rental Calculator не розраховує тарифи за кілометр або оренду з водієм. Потрібне підтвердження менеджера."
  );
}
if (minimumDays == null || minimumDays < 1) {
  addError("minimum_days", "Мінімальний строк має бути цілим числом або текстом на кшталт «1 доба без водія».");
}

const parseDateTime = (value, field) => {
  const text = clean(value);
  if (!text) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/u.test(text)) {
    addError(field, "Дата й час мають бути в ISO 8601 із часовим поясом.");
    return null;
  }
  const timestamp = Date.parse(text);
  if (!Number.isFinite(timestamp)) {
    addError(field, "Некоректна дата або час.");
    return null;
  }
  return { text, timestamp };
};

const pickup = parseDateTime(data.pickup_datetime, "pickup_datetime");
const returnAt = parseDateTime(data.return_datetime, "return_datetime");
let durationHours = null;
let rentalDays = null;
let durationSource = "";

if (pickup || returnAt) {
  if (!pickup) addError("pickup_datetime", "Для періоду оренди потрібні дата й час отримання.");
  if (!returnAt) addError("return_datetime", "Для періоду оренди потрібні дата й час повернення.");
  if (pickup && returnAt) {
    if (returnAt.timestamp <= pickup.timestamp) {
      addError("return_datetime", "Повернення має бути пізніше за отримання.");
    } else {
      durationHours = (returnAt.timestamp - pickup.timestamp) / 3600000;
      rentalDays = Math.max(1, Math.ceil(durationHours / 24));
      durationSource = "date_duration";
    }
  }
} else {
  const statedQuantity = finiteNumber(data.stated_quantity);
  const statedUnit = clean(data.stated_unit).toLowerCase();
  if (statedQuantity == null || statedQuantity <= 0) {
    addError("stated_quantity", "Вкажіть додатну кількість діб/годин або повний період оренди.");
  }
  if (!['day', 'hour'].includes(statedUnit)) {
    addError("stated_unit", "Одиниця оренди має бути day або hour.");
  }
  if (statedQuantity != null && statedQuantity > 0 && ['day', 'hour'].includes(statedUnit)) {
    durationHours = statedUnit === "hour" ? statedQuantity : statedQuantity * 24;
    rentalDays = Math.max(1, Math.ceil(durationHours / 24));
    durationSource = statedUnit === "hour" ? "stated_hours" : "stated_days";
  }
}

const billableDays = rentalDays == null ? null : Math.max(minimumDays, rentalDays);
if (rentalDays != null && billableDays > rentalDays) {
  addWarning(
    "minimum_days_applied",
    `Фактичний строк ${rentalDays} діб, але застосовано мінімум ${billableDays} діб.`
  );
}

const tariffBands = [
  { code: "1_3", label: "1–3", min: 1, max: 3 },
  { code: "4_12", label: "4–12", min: 4, max: 12 },
  { code: "13_29", label: "13–29", min: 13, max: 29 },
  { code: "30_plus", label: "30+", min: 30, max: Number.POSITIVE_INFINITY }
];
const rates = data.rates && typeof data.rates === "object" && !Array.isArray(data.rates)
  ? data.rates
  : {};
const normalizedRates = {};
if (pricingMode === "per_day") {
  if (!data.rates || typeof data.rates !== "object" || Array.isArray(data.rates)) {
    addError("rates", "Передайте об’єкт тарифів 1_3, 4_12, 13_29 і 30_plus.");
  } else {
    tariffBands.forEach((band) => {
      const value = moneyNumber(rates[band.code]);
      if (value == null || value <= 0) {
        addError(
          `rates.${band.code}`,
          `Не задано додатний тариф для діапазону ${band.label} діб.`
        );
      } else {
        normalizedRates[band.code] = roundMoney(value);
      }
    });
  }
}
const selectedBand = billableDays == null
  ? null
  : tariffBands.find((band) => billableDays >= band.min && billableDays <= band.max) || null;
const dailyRate = selectedBand ? normalizedRates[selectedBand.code] ?? null : null;

const depositProvided = data.deposit !== null && data.deposit !== undefined && clean(data.deposit) !== "";
const depositValue = moneyNumber(data.deposit);
let deposit = null;
if (pricingMode === "per_day") {
  if (!depositProvided) {
    addWarning("deposit_missing", "Депозит не заповнений у таблиці; його уточнить менеджер.");
  } else if (depositValue == null) {
    addError("deposit", "Депозит має бути числом у UAH.");
  } else if (depositValue < 0) {
    addError("deposit", "Депозит не може бути від’ємним.");
  } else {
    deposit = roundMoney(depositValue);
  }
}

const calculateChargeItems = (itemsValue, field, allowedUnits) => {
  if (itemsValue == null || itemsValue === "") return { items: [], total: 0 };
  if (!Array.isArray(itemsValue)) {
    addError(field, `${field} має бути масивом.`);
    return { items: [], total: 0 };
  }
  const items = [];
  let total = 0;
  itemsValue.forEach((item, index) => {
    const path = `${field}[${index}]`;
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      addError(path, "Елемент має бути об’єктом.");
      return;
    }
    const code = clean(item.code);
    const label = clean(item.label || item.code);
    const pricingUnit = clean(item.pricing_unit || "per_unit").toLowerCase();
    const unitPrice = moneyNumber(item.unit_price);
    const quantityValue = finiteNumber(item.quantity);
    const quantity = quantityValue == null ? 1 : quantityValue;
    const explicitBillableUnits = finiteNumber(item.billable_units);

    if (!code) addError(`${path}.code`, "Вкажіть код нарахування.");
    if (!allowedUnits.includes(pricingUnit)) {
      addError(`${path}.pricing_unit`, `Непідтримувана одиниця ${pricingUnit || "(порожньо)"}.`);
    }
    if (unitPrice == null || unitPrice < 0) addError(`${path}.unit_price`, "Ціна має бути числом від 0.");
    if (!Number.isFinite(quantity) || quantity <= 0) addError(`${path}.quantity`, "Кількість має бути більшою за 0.");

    let multiplier = 1;
    if (pricingUnit === "per_day") multiplier = billableDays || 0;
    if (pricingUnit === "per_hour") {
      if (explicitBillableUnits == null || explicitBillableUnits <= 0) {
        addError(`${path}.billable_units`, "Для погодинкової послуги вкажіть додатні billable_units.");
        multiplier = 0;
      } else {
        multiplier = explicitBillableUnits;
      }
    }
    if (pricingUnit === "per_unit" || pricingUnit === "per_rental") multiplier = 1;

    if (
      code && allowedUnits.includes(pricingUnit) && unitPrice != null && unitPrice >= 0 &&
      Number.isFinite(quantity) && quantity > 0 && multiplier > 0
    ) {
      const lineTotal = roundMoney(unitPrice * quantity * multiplier);
      items.push({
        code,
        label: label || code,
        pricing_unit: pricingUnit,
        quantity,
        billable_units: multiplier,
        unit_price: roundMoney(unitPrice),
        line_total: lineTotal
      });
      total = roundMoney(total + lineTotal);
    }
  });
  return { items, total };
};

const delivery = calculateChargeItems(data.delivery, "delivery", ["per_unit", "per_rental"]);
const extras = calculateChargeItems(data.extras, "extras", ["per_unit", "per_rental", "per_day", "per_hour"]);

const rentalSubtotal = billableDays != null && dailyRate != null && dailyRate > 0
  ? roundMoney(billableDays * dailyRate)
  : null;
const estimatedTotal = rentalSubtotal == null
  ? null
  : roundMoney(rentalSubtotal + delivery.total + extras.total);
const amountWithDeposit = estimatedTotal == null || deposit == null
  ? null
  : roundMoney(estimatedTotal + deposit);

const copy = {
  uk: {
    title: "Попередній розрахунок оренди",
    car: "Авто",
    period: "Строк",
    days: "діб",
    billed: "До розрахунку",
    tariff: "Тариф",
    rental: "Оренда",
    delivery: "Доставка",
    extras: "Додаткові послуги",
    total: "Орієнтовна вартість послуг",
    deposit: "Повертається депозит",
    depositTbd: "Депозит: уточнить менеджер",
    due: "Сума коштів на старті",
    blocked: "Не вдалося сформувати попередній розрахунок. Дані та умови має уточнити менеджер.",
    disclaimer: "Остаточну вартість, депозит і наявність автомобіля підтвердить менеджер."
  },
  ru: {
    title: "Предварительный расчет аренды",
    car: "Автомобиль",
    period: "Срок",
    days: "суток",
    billed: "К расчету",
    tariff: "Тариф",
    rental: "Аренда",
    delivery: "Доставка",
    extras: "Дополнительные услуги",
    total: "Ориентировочная стоимость услуг",
    deposit: "Возвратный депозит",
    depositTbd: "Депозит: уточнит менеджер",
    due: "Сумма средств на старте",
    blocked: "Не удалось сформировать предварительный расчет. Данные и условия должен уточнить менеджер.",
    disclaimer: "Окончательную стоимость, депозит и наличие автомобиля подтвердит менеджер."
  },
  en: {
    title: "Preliminary rental estimate",
    car: "Car",
    period: "Duration",
    days: "days",
    billed: "Billable",
    tariff: "Rate",
    rental: "Rental",
    delivery: "Delivery",
    extras: "Additional services",
    total: "Estimated service total",
    deposit: "Refundable deposit",
    depositTbd: "Deposit: a manager will confirm",
    due: "Funds required at pickup",
    blocked: "A preliminary estimate could not be prepared. A manager must confirm the missing details and terms.",
    disclaimer: "A manager will confirm the final price, deposit, and vehicle availability."
  }
}[language];

const formatMoney = (value) => {
  const locale = language === "uk" ? "uk-UA" : language === "ru" ? "ru-RU" : "en-US";
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value)} ${currency}`;
};

let offerText = "";
if (errors.length === 0 && rentalSubtotal != null && selectedBand) {
  const lines = [
    copy.title,
    "",
    `${copy.car}: ${clean(data.car_name) || clean(data.car_id) || "—"}`,
    `${copy.period}: ${rentalDays} ${copy.days}`
  ];
  if (billableDays !== rentalDays) lines.push(`${copy.billed}: ${billableDays} ${copy.days}`);
  lines.push(`${copy.tariff} ${selectedBand.label}: ${formatMoney(dailyRate)}/${language === "en" ? "day" : language === "ru" ? "сутки" : "доба"}`);
  lines.push(`${copy.rental}: ${formatMoney(rentalSubtotal)}`);
  if (delivery.total > 0) lines.push(`${copy.delivery}: ${formatMoney(delivery.total)}`);
  if (extras.total > 0) lines.push(`${copy.extras}: ${formatMoney(extras.total)}`);
  lines.push(`${copy.total}: ${formatMoney(estimatedTotal)}`);
  if (deposit == null) {
    lines.push(copy.depositTbd);
  } else {
    lines.push(`${copy.deposit}: ${formatMoney(deposit)}`);
    lines.push(`${copy.due}: ${formatMoney(amountWithDeposit)}`);
  }
  lines.push("", copy.disclaimer);
  offerText = lines.join("\n");
}
if (errors.length > 0) offerText = copy.blocked;

const quote = errors.length === 0 ? {
  schema_version: "1.1",
  status: "calculated",
  car_id: clean(data.car_id) || null,
  car_name: clean(data.car_name) || null,
  currency,
  pricing_mode: pricingMode,
  rule_version: clean(data.rule_version) || "24h-round-up-tariff-v2",
  pricing_version: clean(data.pricing_version) || null,
  duration_source: durationSource,
  duration_hours: durationHours == null ? null : roundMoney(durationHours),
  rental_days: rentalDays,
  minimum_days: minimumDays,
  billable_days: billableDays,
  tariff_band: selectedBand.code,
  tariff_label: selectedBand.label,
  daily_rate: roundMoney(dailyRate),
  rental_subtotal: rentalSubtotal,
  delivery_items: delivery.items,
  delivery_total: delivery.total,
  extra_items: extras.items,
  extras_total: extras.total,
  estimated_total: estimatedTotal,
  deposit,
  amount_with_deposit: amountWithDeposit,
  warnings
} : null;

return {
  status: errors.length === 0 ? "calculated" : "blocked",
  quote_json: quote ? JSON.stringify(quote) : "null",
  offer_text: offerText,
  errors_json: JSON.stringify(errors),
  warnings_json: JSON.stringify(warnings)
};
