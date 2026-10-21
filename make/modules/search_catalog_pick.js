const items = Array.isArray(input.items) ? input.items : [];
const excludeList = Array.isArray(input.exclude) ? input.exclude : [];
const count = Number(input.count) > 0 ? Number(input.count) : 3;
const minSeats = Number(input.min_seats) > 0 ? Number(input.min_seats) : 0;

function keyOf(item) {
  if (item && typeof item === 'object') return String(item.row_number ?? item.name ?? JSON.stringify(item));
  return String(item);
}

function seatsValue(item) {
  const raw = String((item && item.seats) || '').match(/\d+/);
  return raw ? Number(raw[0]) : 0;
}

// The same row can match more than one filter group (tags OR synonyms OR model name),
// so de-duplicate by row_number before picking.
const seen = new Set();
const unique = items.filter((it) => {
  const k = keyOf(it);
  if (seen.has(k)) return false;
  seen.add(k);
  return true;
});

const excludeKeys = new Set(excludeList.map(keyOf));
let pool = unique.filter((it) => !excludeKeys.has(keyOf(it)));
if (minSeats > 0) {
  pool = pool.filter((it) => seatsValue(it) >= minSeats);
}

// Math.random() is NOT random here: Make seeds the code sandbox identically on every
// execution, so two runs return the same draws in the same order (proved with a throwaway
// probe scenario). Left as it was, this shuffle did nothing and every client saw the same
// three cars out of the whole pool. Date.now() does advance between executions, so it seeds
// a small mulberry32 generator instead.
let seed = (Date.now() + pool.length * 2654435761) >>> 0;
function nextRandom() {
  seed = (seed + 1831565813) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

for (let i = pool.length - 1; i > 0; i--) {
  const j = Math.floor(nextRandom() * (i + 1));
  const tmp = pool[i];
  pool[i] = pool[j];
  pool[j] = tmp;
}

const picked = pool.slice(0, count);
return { picked, picked_count: picked.length, pool_size_after_exclude: pool.length };
