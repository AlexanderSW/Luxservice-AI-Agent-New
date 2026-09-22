const clean = (value) => String(value ?? "").trim();
const valueOrDash = (value) => clean(value) || "—";

const language = ["uk", "ru", "en"].includes(clean(input.language).toLowerCase())
  ? clean(input.language).toLowerCase()
  : "uk";
// rental_duration зберігається українською («5 діб», «3 год»); у підсумку показуємо мовою клієнта.
const durationLabel = (value) => {
  const match = clean(value).match(/^(\d+(?:\.\d+)?) (доба|доби|діб|год)$/u);
  if (!match || language === "uk") return clean(value);
  const n = Number(match[1]);
  if (match[2] === "год") return `${n} ${language === "ru" ? (n % 10 === 1 && n % 100 !== 11 ? "час" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "часа" : "часов") : (n === 1 ? "hour" : "hours")}`;
  if (language === "en") return `${n} ${n === 1 ? "day" : "days"}`;
  return `${n} ${n % 10 === 1 && n % 100 !== 11 ? "сутки" : "суток"}`;
};
const intent = clean(input.intent);
const expectedField = clean(input.expected_field);
const flowStage = clean(input.flow_stage);

const copy = {
  uk: {
    summaryTitle: "Перевірте, будь ласка, дані заявки:",
    car: "🚗 Авто",
    date: "📅 Дата",
    duration: "⏳ Строк",
    time: "🕒 Час",
    location: "📍 Місце подачі",
    name: "👤 Ім’я",
    phone: "📞 Телефон",
    summaryHint: "Якщо все правильно — натисніть «Підтвердити». Якщо потрібно щось змінити, натисніть «Змінити дані» або просто напишіть нове значення.",
    confirmButton: "✅ Підтвердити",
    editButton: "✏️ Змінити дані",
    resetButton: "🔄 Почати заново",
    confirmed: "Дякую! Передаю заявку менеджеру — він зв’яжеться з вами найближчим часом.",
    edit: "Напишіть одним повідомленням, що саме змінити: авто, дату, час, місце подачі, ім’я або телефон."
  },
  ru: {
    summaryTitle: "Проверьте, пожалуйста, данные заявки:",
    car: "🚗 Авто",
    date: "📅 Дата",
    duration: "⏳ Срок",
    time: "🕒 Время",
    location: "📍 Место подачи",
    name: "👤 Имя",
    phone: "📞 Телефон",
    summaryHint: "Если всё правильно — нажмите «Подтвердить». Если нужно что-то изменить, нажмите «Изменить данные» или просто напишите новое значение.",
    confirmButton: "✅ Подтвердить",
    editButton: "✏️ Изменить данные",
    resetButton: "🔄 Начать заново",
    confirmed: "Спасибо! Передаю заявку менеджеру — он свяжется с вами в ближайшее время.",
    edit: "Напишите одним сообщением, что именно изменить: авто, дату, время, место подачи, имя или телефон."
  },
  en: {
    summaryTitle: "Please check your request details:",
    car: "🚗 Car",
    date: "📅 Date",
    duration: "⏳ Duration",
    time: "🕒 Time",
    location: "📍 Pickup location",
    name: "👤 Name",
    phone: "📞 Phone",
    summaryHint: "If everything is correct, tap “Confirm”. To change anything, tap “Edit details” or simply send the new value.",
    confirmButton: "✅ Confirm",
    editButton: "✏️ Edit details",
    resetButton: "🔄 Start over",
    confirmed: "Thank you! I’m sending your request to the manager, who will contact you shortly.",
    edit: "Send one message with what you want to change: the car, date, time, pickup location, name, or phone number."
  }
}[language];

if (intent === "lead_edit_request") {
  return { text: copy.edit, reply_markup: "", mode: "edit_request" };
}

if (intent === "lead_confirmation" && flowStage === "confirmed") {
  return { text: copy.confirmed, reply_markup: "", mode: "confirmed" };
}

if (expectedField === "confirmation" && flowStage === "awaiting_confirmation") {
  const text = [
    copy.summaryTitle,
    "",
    `${copy.car}: ${valueOrDash(input.selected_car_name)}`,
    `${copy.date}: ${valueOrDash(input.rental_date)}`,
    ...(clean(input.rental_duration) ? [`${copy.duration}: ${durationLabel(input.rental_duration)}`] : []),
    `${copy.time}: ${valueOrDash(input.rental_time)}`,
    `${copy.location}: ${valueOrDash(input.pickup_location)}`,
    `${copy.name}: ${valueOrDash(input.client_name)}`,
    `${copy.phone}: ${valueOrDash(input.client_phone)}`,
    ...(clean(input.quote_text) ? ["", clean(input.quote_text)] : []),
    "",
    copy.summaryHint
  ].join("\n");
  const replyMarkup = JSON.stringify({
    inline_keyboard: [
      [{ text: copy.confirmButton, callback_data: "confirm_lead" }],
      [{ text: copy.editButton, callback_data: "edit_lead" }],
      [{ text: copy.resetButton, callback_data: "/reset" }]
    ]
  });
  return { text, reply_markup: replyMarkup, mode: "summary" };
}

return {
  text: clean(input.ai_reply),
  reply_markup: "",
  mode: "normal"
};
