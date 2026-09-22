const clean = (value) => String(value ?? "").trim();

const monthStems = [
  ["січ", "январ", "jan"], ["лют", "феврал", "feb"], ["берез", "март", "mar"],
  ["квіт", "апрел", "apr"], ["трав", "мая", "may", "май"], ["черв", "июн", "jun"],
  ["лип", "июл", "jul"], ["серп", "август", "aug"], ["верес", "сентябр", "sep"],
  ["жовт", "октябр", "oct"], ["листоп", "ноябр", "nov"], ["груд", "декабр", "dec"]
];
const monthFromWord = (word) => {
  const w = word.toLocaleLowerCase("uk-UA");
  const index = monthStems.findIndex((stems) => stems.some((stem) => w.startsWith(stem)));
  return index === -1 ? null : index + 1;
};

const daysBetween = (a, b) => Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86400000);
const validDate = ({ y, m, d }) => {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
};

// «з 2 по 10 вересня» -> 8 діб: кінцева дата мінус початкова (повернення в той самий час).
const periodDaysFromDates = (text, todayIso) => {
  const today = new Date(clean(todayIso));
  if (!Number.isFinite(today.getTime())) return null;
  const todayDate = { y: today.getUTCFullYear(), m: today.getUTCMonth() + 1, d: today.getUTCDate() };

  let source = text.toLocaleLowerCase("uk-UA").replace(/\d{1,2}:\d{2}/gu, " ");
  let explicitYear = null;
  source = source.replace(/\b(20\d{2})\b/gu, (_, year) => {
    explicitYear = Number(year);
    return " ";
  });

  const tokens = [];
  // Місяць може стояти після числа («20 вересня») або перед ним («September 20», англійський порядок).
  const pattern = /(\d{1,2})\s*[./]\s*(\d{1,2})(?:\s*[./]\s*\d{2,4})?|(?:([a-zа-яіїєґё]{3,})\.?\s*)?(\d{1,2})(?:st|nd|rd|th)?(?:\s*([a-zа-яіїєґё]+))?/giu;
  let match;
  while ((match = pattern.exec(source)) !== null) {
    if (match[1] !== undefined) {
      tokens.push({ d: Number(match[1]), m: Number(match[2]) });
    } else {
      const month = (match[3] ? monthFromWord(match[3]) : null) ?? (match[5] ? monthFromWord(match[5]) : null);
      tokens.push({ d: Number(match[4]), m: month });
    }
  }
  if (tokens.length !== 2) return null;
  // Місяць, названий один раз («September 20–25»), поширюємо на обидві дати лише за явного маркера діапазону.
  const rangeMarker = /\d\s*(?:st|nd|rd|th)?\s*(?:[-–—]|to|until|till|through)\s*\d/u.test(source);
  if (tokens[1].m == null && tokens[0].m != null && rangeMarker) tokens[1].m = tokens[0].m;
  if (tokens[1].m == null) return null;
  if (tokens[0].m == null) tokens[0].m = tokens[1].m;

  let startYear = explicitYear ?? todayDate.y;
  let start = { y: startYear, m: tokens[0].m, d: tokens[0].d };
  if (!validDate(start)) return null;
  if (explicitYear == null && daysBetween(todayDate, start) < 0) start = { ...start, y: startYear + 1 };
  let end = { y: start.y, m: tokens[1].m, d: tokens[1].d };
  if (!validDate(end)) return null;
  if (daysBetween(start, end) <= 0) end = { ...end, y: end.y + 1 };
  if (!validDate(end)) return null;
  return daysBetween(start, end);
};

const wordNumbers = {
  одну: 1, одна: 1, один: 1, два: 2, дві: 2, двое: 2, три: 3, чотири: 4, четыре: 4, "п'ять": 5, "п’ять": 5, пять: 5,
  шість: 6, шесть: 6, сім: 7, семь: 7, вісім: 8, восемь: 8, "дев'ять": 9, "дев’ять": 9, девять: 9, десять: 10
};
const durationFromText = (value) => {
  const text = clean(value).toLocaleLowerCase("uk-UA");
  if (!text) return null;
  if (/\d\s*[-–—]\s*\d/u.test(text)) return null;
  const numeric = (raw) => {
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : (wordNumbers[raw] ?? null);
  };
  let m = text.match(/(\d+(?:[.,]\d+)?|[а-яіїєґё'’]+)\s*(тижн\S*|недел\S*|weeks?)/iu);
  if (m) {
    const n = numeric(m[1].replace(",", "."));
    if (n != null) return { quantity: n * 7, unit: "day" };
  }
  m = text.match(/(\d+(?:[.,]\d+)?|[а-яіїєґё'’]+)\s*(діб\S*|дн\S*|дне\S*|ден\S*|доб\S*|сут\S*|days?)/iu);
  if (m) {
    const n = numeric(m[1].replace(",", "."));
    if (n != null) return { quantity: n, unit: "day" };
  }
  m = text.match(/(\d+(?:[.,]\d+)?|[а-яіїєґё'’]+)\s*(год\S*|час\S*|hours?)/iu);
  if (m) {
    const n = numeric(m[1].replace(",", "."));
    if (n != null) return { quantity: n, unit: "hour" };
  }
  if (/^(на\s+)?(одну\s+)?(добу|доба|сутки|суток|day)$/iu.test(text)) return { quantity: 1, unit: "day" };
  if (/^(на\s+)?(тиждень|неделю|week)$/iu.test(text)) return { quantity: 7, unit: "day" };
  return null;
};

// Тривалість, названа клієнтом у поточному повідомленні (лише доби/тижні; «через 3 дні» — це зсув старту, а не строк).
const durationFromMessage = (value) => {
  const text = clean(value).toLocaleLowerCase("uk-UA");
  if (!text) return null;
  const pattern = /(\d+(?:[.,]\d+)?|[а-яіїєґё'’]+)\s*(тижн\S*|недел\S*|weeks?|діб\S*|дн\S*|дне\S*|ден\S*|доб\S*|сут\S*|days?)/giu;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    const before = text.slice(Math.max(0, match.index - 14), match.index);
    if (/(?:через|після|за|спустя|after|in)\s*$/iu.test(before)) continue;
    const raw = match[1].replace(",", ".");
    const number = Number(raw);
    const quantity = Number.isFinite(number) && number > 0 ? number : (wordNumbers[raw] ?? null);
    if (quantity == null) continue;
    const isWeek = /^(тижн|недел|week)/iu.test(match[2]);
    return { quantity: isWeek ? quantity * 7 : quantity, unit: "day" };
  }
  return null;
};
