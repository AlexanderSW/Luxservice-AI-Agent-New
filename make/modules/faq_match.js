// faq_lookup scenario tool: turns raw vector-store hits into candidates for the agent.
// Runs in code:ExecuteCode inside [DEV] faq_lookup. Inputs: items (aggregated searchVectorStore
// bundles: {score, attributes}), low (noise floor).
// Calibration 2026-09-24 (context/Knowledge_Layer_Design.md §3.4): correct hits scored 0.37–0.71,
// off-topic/unsupported questions ≤ 0.29 — but a wrong entry can score as high as a right one
// (trailer → late_return 0.487; right answers 0.485 vs 0.481 runner-up). So the score only filters
// noise; every candidate carries its canonical `question` and the agent decides if one really
// answers the client. No "exact" tier on purpose: it would signal confidence the score can't give.
const items = Array.isArray(input.items) ? input.items : [];
const LOW = Number(input.low) > 0 ? Number(input.low) : 0.3;

function parse(hit) {
  const a = (hit && hit.attributes) || {};
  return {
    id: String(a.faq_id || ''),
    type: String(a.type || 'answer'),
    question: String(a.question || ''),
    answer: String(a.answer || ''),
    action: String(a.action || ''),
    score: Math.round(Number((hit && hit.score) || 0) * 1000) / 1000,
  };
}

const parsed = items.map(parse).filter((x) => x.id && x.answer).sort((a, b) => b.score - a.score);
const kept = parsed.filter((x) => x.score >= LOW).slice(0, 3);

return { match: kept.length ? 'candidates' : 'none', items: kept };
