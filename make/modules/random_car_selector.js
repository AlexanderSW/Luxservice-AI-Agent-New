const rawCandidates = String(input.candidates_text ?? "").trim();
const previousRecommendations = String(input.previous_recommended_cars ?? "");
const currentMessage = String(input.current_message ?? "");
const language = String(input.language ?? "uk").trim().toLowerCase();
const rawBudget = String(input.budget ?? "").trim();
const requestedCount = Number(input.count);
const count = Number.isFinite(requestedCount)
  ? Math.max(1, Math.min(10, Math.floor(requestedCount)))
  : 3;
const delimiter = "\n---CAR---\n";

const normalize = (value) => String(value ?? "")
  .toLocaleLowerCase("uk-UA")
  .replace(/[’'`]/g, "")
  .replace(/[^\p{L}\p{N}]+/gu, " ")
  .trim();

const modelFromBlock = (block) => {
  const match = String(block).match(/(?:^|\n)[ \t]*-?[ \t]*Авто:[ \t]*([^\r\n]*)/i);
  return match ? match[1].trim() : "";
};
const fieldFromBlock = (block, label) => {
  const escapedLabel = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = String(block).match(new RegExp(`(?:^|\\n)[ \\t]*-?[ \\t]*${escapedLabel}:[ \\t]*([^\\r\\n]*)`, "i"));
  return match ? match[1].trim() : "";
};

const amountPattern = String.raw`(?:\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)(?:[.,]\d{1,2})?(?:\s*(?:тис\.?|тыс\.?|k))?`;
const amountNumber = (value) => {
  const thousands = /тис|тыс|k/iu.test(value);
  const number = Number(value.replace(/тис\.?|тыс\.?|k/giu, "").replace(/\s/g, "").replace(",", "."));
  return number * (thousands ? 1000 : 1);
};
const numericAmounts = (value) => (String(value ?? "").match(new RegExp(amountPattern, "giu")) ?? [])
  .map(amountNumber).filter((number) => Number.isFinite(number) && number >= 0);
const unsupportedUnit = (value) => /[$€£]|usd|eur|долар|доллар|євро|евро|(?:\/|за\s+)(?:км|km|год|час|hour)|всього|всего|загалом|total|за\s+(?:весь|увесь|всю|\d+\s*(?:дн|днів|дней|діб))/iu.test(value);
const dailyPrice = (value) => {
  const price = String(value ?? "").trim();
  // Never compare per-km/hour, foreign-currency, or unknown-unit prices with UAH/day.
  if (unsupportedUnit(price) || !/грн|грив|uah|₴/iu.test(price) || !/доба|добу|день|сут|day/iu.test(price)) return null;
  const amounts = numericAmounts(price);
  return amounts.length === 1 && amounts[0] > 0 ? amounts[0] : null;
};

// Prefer the explicit constraint in this message: the parser may drop "від"
// or replace a previously saved range. Match a budget phrase, not dates/phones.
const currentBudgetPhrase = (message) => {
  const text = String(message ?? "").toLowerCase().replace(/[«»"`]/g, " ");
  const number = `(${amountPattern})`;
  const patterns = [
    `(?:від|от|from)\\s*${number}\\s*(?:грн\\.?|uah|₴)?\\s*(?:до|to|[-–—])\\s*${number}`,
    `${number}\\s*[-–—]\\s*${number}`,
    `(?:від|от|from|до|up to|мінімум|минимум|максимум)\\s*${number}`,
    `(?:бюджет(?:ом)?|budget)\\s*[:=]?\\s*${number}`
  ];
  for (const pattern of patterns) {
    const match = text.match(new RegExp(`(?:^|[^\\p{L}\\p{N}])(${pattern})(?![\\p{L}\\p{N}])`, "iu"));
    if (!match) continue;
    const amounts = numericAmounts(match[1]);
    if (!amounts.every((n) => n >= 100) && !/бюджет|budget|грн|uah|₴/iu.test(text)) continue;
    return { value: match[1], invalid: unsupportedUnit(text) };
  }
  return null;
};

// A bare budget is treated as a daily ceiling because the selection flow asks
// for the client's budget per day. Explicit wording determines the bound:
// "до 1500" means <= 1500, "від 1500" means >= 1500, and a range uses both.
const parseDailyBudget = (value) => {
  const text = String(value ?? "").trim().toLocaleLowerCase("uk-UA");
  if (!text || text === "null") return { min: null, max: null };
  if (unsupportedUnit(text)) return { min: null, max: null, invalid: true };
  const amounts = numericAmounts(text);
  if (amounts.length === 0) return { min: null, max: null, invalid: true };
  const lowerBound = /(?:^|\s)(?:від|от|понад|більше|мінімум|минимум|min(?:imum)?|from|over|more than)(?:\s|$)/iu.test(text);
  const upperBound = /(?:^|\s)(?:до|максимум|max|up to|under|less than)(?:\s|$)/iu.test(text);
  const range = amounts.length === 2 && (/[–—-]/u.test(text) || /\s(?:до|to)\s/iu.test(text));
  if (range) return { min: amounts[0], max: amounts[1], invalid: amounts[0] > amounts[1] };
  if (amounts.length !== 1) return { min: null, max: null, invalid: true };
  if (lowerBound) return { min: amounts[0], max: null };
  if (upperBound || amounts.length === 1) return { min: null, max: amounts.at(-1) };
  return { min: null, max: Math.max(...amounts) };
};

const catalogLabels = new Set([
  "авто", "клас", "місць", "коробка", "витрата", "ціна від", "застава",
  "мін строк", "з водієм", "виїзд за кордон", "статус", "теги"
].map(normalize));
const validModel = (model) => {
  const normalized = normalize(model);
  return normalized.length >= 2 && !catalogLabels.has(normalized);
};

const uniqueByModel = new Map();
for (const block of rawCandidates.split(delimiter).map((item) => item.trim()).filter(Boolean)) {
  const model = modelFromBlock(block);
  const key = normalize(model);
  if (validModel(model) && key && !uniqueByModel.has(key)) {
    uniqueByModel.set(key, {
      block,
      model,
      key,
      className: fieldFromBlock(block, "Клас"),
      transmission: fieldFromBlock(block, "Коробка"),
      price: fieldFromBlock(block, "Ціна від"),
      priceNumber: dailyPrice(fieldFromBlock(block, "Ціна від")),
      tags: fieldFromBlock(block, "Теги")
    });
  }
}

const explicitBudget = currentBudgetPhrase(currentMessage);
const budget = parseDailyBudget(explicitBudget?.value ?? rawBudget);
if (explicitBudget?.invalid) budget.invalid = true;
const hasBudget = budget.min !== null || budget.max !== null;
const canonicalBudget = budget.invalid ? (explicitBudget ? currentMessage : rawBudget)
  : budget.min !== null && budget.max !== null ? `${budget.min}–${budget.max} грн/доба`
  : budget.min !== null ? `від ${budget.min} грн/доба`
  : budget.max !== null ? `${budget.max} грн/доба` : "";
const allCandidates = [...uniqueByModel.values()];
const candidates = budget.invalid ? [] : !hasBudget
  ? allCandidates
  : allCandidates.filter((item) => item.priceNumber !== null
    && (budget.min === null || item.priceNumber >= budget.min)
    && (budget.max === null || item.priceNumber <= budget.max));
const previousModels = new Set(previousRecommendations.split(";").map(normalize).filter(Boolean));
const requestedTags = [input.primary_search_tag, input.secondary_search_tag, input.third_search_tag]
  .map(normalize)
  .filter(Boolean);
const tagSynonyms = {
  hatchback: ["hatchback", "хетчбек", "хечбек"],
  economy: ["economy", "економ", "бюджет"],
  compact: ["compact", "компакт"],
  city: ["city", "місто", "міський"],
  minivan: ["minivan", "мінівен", "мікроавтобус"]
};
const unseenCandidates = previousModels.size > 0
  ? candidates.filter((item) => !previousModels.has(item.key))
  : [...candidates];
const pool = unseenCandidates.length > 0 ? unseenCandidates : [...candidates];

for (let index = pool.length - 1; index > 0; index -= 1) {
  const randomIndex = Math.floor(Math.random() * (index + 1));
  [pool[index], pool[randomIndex]] = [pool[randomIndex], pool[index]];
}

pool.sort((left, right) => {
  const score = (item) => requestedTags.reduce((total, tag) => {
    const haystack = normalize(`${item.model} ${item.className} ${item.tags}`);
    const terms = tagSynonyms[tag] ?? [tag];
    return total + (terms.some((term) => haystack.includes(normalize(term))) ? 1 : 0);
  }, 0);
  return score(right) - score(left);
});

const selected = pool.slice(0, count);
const selectedModels = selected.map((item) => item.model).filter(Boolean);
const moreLabels = {
  uk: "🔄 Показати інші",
  ru: "🔄 Показать другие",
  en: "🔄 Other options"
};
const choicePrompts = {
  uk: "Оберіть варіант кнопкою або напишіть номер чи назву.",
  ru: "Выберите вариант кнопкой или напишите номер либо название.",
  en: "Choose an option with a button, or send its number or name."
};
const pricePrefixes = { uk: "від", ru: "от", en: "from" };
const formatCarLine = (item, index) => {
  const details = [item.className, item.transmission, item.price ? `${pricePrefixes[language] ?? pricePrefixes.uk} ${item.price}` : ""].filter(Boolean);
  return `${index + 1}. ${item.model}${details.length ? ` — ${details.join(", ")}` : ""}`;
};
const compactButtonText = (value) => Array.from(String(value ?? "")).slice(0, 52).join("");
const inlineKeyboard = selectedModels.map((model, index) => [{
  text: `${index + 1}. ${compactButtonText(model)}`,
  callback_data: `choice_${index + 1}`
}]);
if (selectedModels.length > 0) {
  inlineKeyboard.push([{
    text: moreLabels[language] ?? moreLabels.uk,
    callback_data: "other_options"
  }]);
}

const budgetLabels = {
  uk: budget.min !== null && budget.max !== null ? `від ${budget.min} до ${budget.max}` : budget.min !== null ? `від ${budget.min}` : `до ${budget.max}`,
  ru: budget.min !== null && budget.max !== null ? `от ${budget.min} до ${budget.max}` : budget.min !== null ? `от ${budget.min}` : `до ${budget.max}`,
  en: budget.min !== null && budget.max !== null ? `${budget.min}–${budget.max}` : budget.min !== null ? `from ${budget.min}` : `up to ${budget.max}`
};
const l = ["uk", "ru", "en"].includes(language) ? language : "uk";
const label = budgetLabels[l];
const budgetIntros = { uk: `За каталожними тарифами ${label} грн/доба:`, ru: `По тарифам каталога ${label} грн/сутки:`, en: `At catalog rates ${label} UAH/day:` };
const noMatches = {
  uk: `За цими критеріями${hasBudget ? ` (${label} грн/доба)` : ""} авто в каталозі не знайшлося. Який критерій підбору можемо змінити?`,
  ru: `По этим критериям${hasBudget ? ` (${label} грн/сутки)` : ""} авто в каталоге не нашлось. Какой критерий подбора можем изменить?`,
  en: `No cars matched these criteria${hasBudget ? ` (${label} UAH/day)` : ""} in the catalog. Which criterion can we change?`
};
const clarify = { uk: "Уточніть, будь ласка, бюджет у гривнях за добу: від якої та до якої суми?", ru: "Уточните бюджет в гривнах за сутки: от какой и до какой суммы?", en: "What is your daily budget range in UAH?" };
const disclaimer = { uk: "Ціни вказані «від»; тариф на ваш строк і наявність підтвердить менеджер.", ru: "Цены указаны «от»; тариф на ваш срок и наличие подтвердит менеджер.", en: "These are starting prices; a manager will confirm the rate for your rental duration and availability." };
const budgetReply = selected.length ? `${budgetIntros[l]}\n\n${selected.map(formatCarLine).join("\n")}\n\n${disclaimer[l]}\n\n${choicePrompts[l]}` : noMatches[l];

return {
  // A complete deterministic reply for budget/no-match paths, independent of AI #48 output.
  safe_reply: budget.invalid ? clarify[l] : hasBudget || !selected.length ? budgetReply : "",
  normalized_budget: canonicalBudget,
  expected_field: selected.length ? "recommendation_choice" : budget.invalid ? "budget" : "",
  flow_stage: selected.length ? "awaiting_recommendation_choice" : "awaiting_selection_criteria",
  selected_text: selected.map((item) => item.block).join("\n\n"),
  selected_models: selectedModels.join("; "),
  selected_model_1: selectedModels[0] ?? "",
  selected_model_2: selectedModels[1] ?? "",
  selected_model_3: selectedModels[2] ?? "",
  list_text: selected.map(formatCarLine).join("\n"),
  choice_prompt: selectedModels.length > 0 ? (choicePrompts[language] ?? choicePrompts.uk) : "",
  reply_markup: selectedModels.length > 0 ? JSON.stringify({ inline_keyboard: inlineKeyboard }) : "",
  candidate_count: candidates.length,
  selected_count: selected.length,
  excluded_previous_count: candidates.length - unseenCandidates.length,
  budget_limit: budget.max ?? "",
  minimum_budget: budget.min ?? "",
  excluded_over_budget_count: allCandidates.length - candidates.length,
  excluded_outside_budget_count: allCandidates.length - candidates.length
};
