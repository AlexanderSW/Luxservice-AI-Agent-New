import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const code = await readFile(path.join(here, "..", "make", "modules", "random_car_selector.js"), "utf8");
const candidates = await readFile(path.join(here, "fixtures", "car_candidates.txt"), "utf8");
const execute = new Function("input", code);

const modelsSeen = new Set();
for (let run = 0; run < 200; run += 1) {
  const result = execute({
    candidates_text: candidates,
    previous_recommended_cars: "",
    current_message: "Потрібен кросовер",
    language: "uk",
    count: 3
  });
  const models = result.selected_models.split("; ").filter(Boolean);
  assert.equal(result.candidate_count, 5);
  assert.equal(result.selected_count, 3);
  assert.equal(new Set(models).size, 3);
  assert.deepEqual([result.selected_model_1, result.selected_model_2, result.selected_model_3], models);
  const markup = JSON.parse(result.reply_markup);
  assert.equal(markup.inline_keyboard.length, 4);
  assert.deepEqual(markup.inline_keyboard.slice(0, 3).map((row) => row[0].callback_data), ["choice_1", "choice_2", "choice_3"]);
  assert.equal(markup.inline_keyboard.at(-1)[0].callback_data, "other_options");
  assert.equal(markup.inline_keyboard.at(-1)[0].text, "🔄 Показати інші");
  assert.equal(result.list_text.split("\n").length, 3);
  models.forEach((model) => assert.match(result.list_text, new RegExp(model.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "u")));
  assert.equal(result.choice_prompt, "Оберіть варіант кнопкою або напишіть номер чи назву.");
  models.forEach((model) => modelsSeen.add(model));
}
assert.ok(modelsSeen.size > 3, "Repeated runs should not always return the same first three cars");

const alternative = execute({
  candidates_text: candidates,
  previous_recommended_cars: "BMW X5; Toyota RAV4; Skoda Kodiaq",
  current_message: "Покажіть інші варіанти",
  language: "en",
  count: 3
});
assert.equal(alternative.candidate_count, 5);
assert.equal(alternative.selected_count, 2);
assert.equal(alternative.excluded_previous_count, 3);
assert.doesNotMatch(alternative.selected_models, /BMW X5|Toyota RAV4|Skoda Kodiaq/);
assert.equal(JSON.parse(alternative.reply_markup).inline_keyboard.at(-1)[0].text, "🔄 Other options");

const repeatedQuery = execute({
  candidates_text: candidates,
  previous_recommended_cars: "BMW X5; Toyota RAV4; Skoda Kodiaq",
  current_message: "Потрібен кросовер",
  primary_search_tag: "suv",
  secondary_search_tag: "economy",
  language: "uk",
  count: 3
});
assert.equal(repeatedQuery.selected_count, 2);
assert.equal(repeatedQuery.excluded_previous_count, 3);
assert.doesNotMatch(repeatedQuery.selected_models, /BMW X5|Toyota RAV4|Skoda Kodiaq/);

const taggedCandidates = [
  ["Ford Fiesta", "Економ клас", "hatchback, economy, compact"],
  ["Hyundai Accent", "Економ клас", "hatchback, economy, city"],
  ["Honda Fit/Jazz", "Економ клас", "hatchback, economy, compact"],
  ["Audi A3", "Преміум", "hatchback, premium, city"],
  ["Toyota Camry", "Бізнес", "sedan, business, city"]
].map(([model, className, tags]) => `- Авто: ${model}\n  Клас: ${className}\n  Коробка: AT\n  Ціна від: 1000 грн/доба\n  Теги: ${tags}`).join("\n---CAR---\n");
const ranked = execute({
  candidates_text: taggedCandidates,
  previous_recommended_cars: "",
  current_message: "хечбек економ",
  primary_search_tag: "hatchback",
  secondary_search_tag: "economy",
  language: "uk",
  count: 3
});
assert.equal(ranked.selected_count, 3);
assert.deepEqual(new Set(ranked.selected_models.split("; ")), new Set(["Ford Fiesta", "Hyundai Accent", "Honda Fit/Jazz"]));
assert.equal(ranked.list_text.split("\n").length, 3);

const emptyPlaceholder = execute({
  candidates_text: "- Авто: \n  Клас: \n  Місць: \n  Коробка: \n  Ціна від: \n  Застава:",
  previous_recommended_cars: "",
  current_message: "хечбек економ",
  primary_search_tag: "city",
  secondary_search_tag: "hatchback",
  third_search_tag: "economy",
  language: "uk",
  count: 3
});
assert.equal(emptyPlaceholder.candidate_count, 0);
assert.equal(emptyPlaceholder.selected_count, 0);
assert.equal(emptyPlaceholder.selected_models, "");
assert.equal(emptyPlaceholder.list_text, "");
assert.equal(emptyPlaceholder.choice_prompt, "");
assert.equal(emptyPlaceholder.reply_markup, "");

const withinBudget = execute({
  candidates_text: candidates,
  previous_recommended_cars: "",
  current_message: "які машини до 4000 грн на добу?",
  budget: "4000 грн/доба",
  language: "uk",
  count: 5
});
assert.equal(withinBudget.candidate_count, 4);
assert.equal(withinBudget.budget_limit, 4000);
assert.equal(withinBudget.excluded_over_budget_count, 1);
assert.equal(withinBudget.selected_count, 4);
assert.doesNotMatch(withinBudget.selected_models, /BMW X5/);
assert.doesNotMatch(withinBudget.list_text, /5000 грн/);

const formattedBudget = execute({
  candidates_text: candidates,
  previous_recommended_cars: "",
  current_message: "за 3 200 гривень на добу",
  budget: "3 200 грн/доба",
  language: "uk",
  count: 5
});
assert.equal(formattedBudget.budget_limit, 3200);
assert.equal(formattedBudget.candidate_count, 2);
assert.deepEqual(new Set(formattedBudget.selected_models.split("; ")), new Set(["Toyota RAV4", "Hyundai Tucson"]));

const lowerBoundIsNotCeiling = execute({
  candidates_text: candidates,
  previous_recommended_cars: "",
  current_message: "авто від 4000 грн на добу",
  budget: "від 4000 грн/доба",
  language: "uk",
  count: 5
});
assert.equal(lowerBoundIsNotCeiling.minimum_budget, 4000);
assert.equal(lowerBoundIsNotCeiling.budget_limit, "");
assert.equal(lowerBoundIsNotCeiling.candidate_count, 1);
assert.equal(lowerBoundIsNotCeiling.selected_models, "BMW X5");

const budgetRange = execute({
  candidates_text: candidates,
  previous_recommended_cars: "",
  current_message: "авто від 3200 до 3500 грн на добу",
  budget: "3200–3500 грн/доба",
  language: "uk",
  count: 5
});
assert.equal(budgetRange.minimum_budget, 3200);
assert.equal(budgetRange.budget_limit, 3500);
assert.deepEqual(new Set(budgetRange.selected_models.split("; ")), new Set(["Toyota RAV4", "Skoda Kodiaq", "Mazda CX-5"]));

console.log("random-car-selector: OK");
