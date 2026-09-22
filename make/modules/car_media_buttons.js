const rawCarUrl = String(input.car_url ?? "").trim();
const rawPhotoUrl = String(input.photo_url ?? "").trim();

const validHttpUrl = (value) => {
  return /^https?:\/\/[^\s]+$/iu.test(value);
};

const inlineKeyboard = [];
if (validHttpUrl(rawPhotoUrl)) {
  inlineKeyboard.push([{ text: "📷 Фото авто", url: rawPhotoUrl }]);
}
if (validHttpUrl(rawCarUrl)) {
  inlineKeyboard.push([{ text: "🔗 Сторінка авто", url: rawCarUrl }]);
}

return {
  reply_markup: inlineKeyboard.length > 0 ? JSON.stringify({ inline_keyboard: inlineKeyboard }) : "",
  photo_url: validHttpUrl(rawPhotoUrl) ? rawPhotoUrl : "",
  car_url: validHttpUrl(rawCarUrl) ? rawCarUrl : "",
  button_count: inlineKeyboard.length
};
