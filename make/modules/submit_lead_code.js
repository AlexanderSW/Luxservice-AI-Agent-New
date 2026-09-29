// [DEV] submit_lead: validates required fields and decides create vs idempotent-skip.
// input.existing is the aggregated (0 or 1 item) match from filterRows on the Leads sheet,
// keyed by lead_key = chat_id|car_name|period (AGENTS.md 19: array element access is done
// here in code, not via Make mapper dot-paths, to stay on the confirmed-working pattern).
const clean = (value) => String(value ?? "").trim();

const chatId = clean(input.chat_id);
const carName = clean(input.car_name);
const period = clean(input.period);
const clientPhone = clean(input.client_phone);

const missing = [];
if (!clientPhone) missing.push("client_phone");
if (!carName) missing.push("car_name");
if (!period) missing.push("period");

if (missing.length > 0) {
  return { status: "invalid", missing_fields: missing.join(","), lead_key: "", lead_status: "", exists: false };
}

const leadKey = `${chatId}|${carName}|${period}`;
// BasicAggregator emits exactly one bundle even when its feeder matched zero rows --
// on zero matches that bundle's fields are all null, not an empty array (confirmed live,
// distinct from AGENTS.md 19). row_number is only non-null for a REAL matched row.
const existingCandidate = (Array.isArray(input.existing) ? input.existing : [])[0] || null;
const existing = existingCandidate && existingCandidate.row_number != null ? existingCandidate : null;

if (existing) {
  return {
    status: "exists",
    missing_fields: "",
    lead_key: leadKey,
    lead_status: clean(existing.lead_status) || "new",
    exists: true
  };
}

return { status: "new", missing_fields: "", lead_key: leadKey, lead_status: "new", exists: false };
