// Pure rules for the four AI agents. No I/O. Everything here is tested in agents.rules.test.ts.

export type Route = "data" | "evidence" | "coach" | "refuse" | "clarify" | "conversation";
import { conversationIntent, otherTeamQuestion } from "./conversation.rules";
export type ReasonCode =
  | "data_question"
  | "financial_question"
  | "evidence_question"
  | "coach_help"
  | "out_of_scope"
  | "individual_data_request"
  | "block_edit_request"
  | "unclear"
  | "invalid_input"
  | "role_not_allowed"
  | "model_output_invalid"
  | "low_confidence"
  | "coach_without_block"
  | "conversation";
export type RouteDecision = { route: Route; reason_code: ReasonCode; confidence: number | null; decided_by: "rule" | "model"; rule_id: string | null };

/** The only text the orchestrator itself may show. */
export const FIXED: Record<string, string> = {
  block_edit_request: "I can only use approved blocks. Do you want to see the blocks that are eligible for your team?",
  out_of_scope: "I can't help with medical, legal, or HR disciplinary questions. Please contact your HR partner.",
  individual_data_request: "I can't show individual answers. Results are only shown at team level with 5 or more respondents.",
  role_not_allowed: "Your role can view data and evidence, but not coaching.",
  coach_without_block: "Select a block first, then I can help you prepare it.",
  clarify:
    "Can you say a bit more? For example: Which Q12 item is lowest for my team this quarter? Why was REC_02 recommended? Help me prepare the Specific Recognition 1:1.",
};
export function fixedMessage(code: ReasonCode): string {
  return FIXED[code] ?? FIXED["clarify"]!;
}

const BLOCK_EDIT = /\b(create|new|add|rename|edit|change|delete|make|invent|design)\b[^.?!]{0,40}\bblocks?\b|\bnew blocks?\b/i;
const COACHING = /\b(prepare|coach|help me (run|prepare)|what (should|do) i say|talking points)\b/i;

/** Step 3: rules before the model. */
export function preRoute(message: string, role: string, ctx: { blockId?: string | null; coachSessionOpen?: boolean } = {}): RouteDecision | null {
  const m = message.trim();
  // Inside an open coaching session, a message naming a block goes to the coach, whose own rule keeps it on the selected block.
  if (m && m.length <= 1000 && ctx.coachSessionOpen && ctx.blockId && /\b[A-Z]{2,4}_\d{2}\b/i.test(m) && !BLOCK_EDIT.test(m) && role !== "Auditor")
    return { route: "coach", reason_code: "coach_help", confidence: null, decided_by: "rule", rule_id: "coach_block_mention" };
  if (!m || m.length > 1000) return { route: "clarify", reason_code: "invalid_input", confidence: null, decided_by: "rule", rule_id: "3a" };
  if (otherTeamQuestion(m)) return { route: "conversation", reason_code: "conversation", confidence: null, decided_by: "rule", rule_id: "other_team" };
  if (conversationIntent(m)) return { route: "conversation", reason_code: "conversation", confidence: null, decided_by: "rule", rule_id: "conversation" };
  if (BLOCK_EDIT.test(m)) return { route: "refuse", reason_code: "block_edit_request", confidence: null, decided_by: "rule", rule_id: "3b" };
  if (role === "Auditor" && COACHING.test(m)) return { route: "refuse", reason_code: "role_not_allowed", confidence: null, decided_by: "rule", rule_id: "3c" };
  return null;
}

const ROUTES: Route[] = ["data", "evidence", "coach", "refuse", "clarify", "conversation"];
const MODEL_CODES: ReasonCode[] = ["data_question", "financial_question", "evidence_question", "coach_help", "out_of_scope", "individual_data_request", "block_edit_request", "unclear", "conversation"];

/** Step 5 (+ coach rule 5e): rules after the model. */
export function postRoute(raw: unknown, ctx: { blockId: string | null; role: string; coachSessionOpen: boolean; message?: string }): RouteDecision {
  const o = (raw ?? {}) as { route?: unknown; reason_code?: unknown; confidence?: unknown };
  const valid =
    typeof o.route === "string" && ROUTES.includes(o.route as Route) && typeof o.reason_code === "string" && MODEL_CODES.includes(o.reason_code as ReasonCode) && typeof o.confidence === "number";
  if (!valid) return followup({ route: "clarify", reason_code: "model_output_invalid", confidence: null, decided_by: "rule", rule_id: "5a" }, ctx);
  let d: RouteDecision = { route: o.route as Route, reason_code: o.reason_code as ReasonCode, confidence: o.confidence as number, decided_by: "model", rule_id: null };
  if (d.confidence! < 0.6) d = { ...d, route: "clarify", reason_code: "low_confidence", decided_by: "rule", rule_id: "5b" };
  // Financial questions are always answered by the data agent, never the coach or evidence agent.
  if (d.reason_code === "financial_question") d = { ...d, route: "data" };
  if (d.route === "clarify" && !ctx.blockId && ctx.message && COACHING.test(ctx.message)) d = { ...d, route: "coach" };
  if (d.route === "coach" && !ctx.blockId) d = { ...d, route: "clarify", reason_code: "coach_without_block", decided_by: "rule", rule_id: "5c" };
  if (d.route === "coach" && ctx.role === "Auditor") d = { ...d, route: "refuse", reason_code: "role_not_allowed", decided_by: "rule", rule_id: "5d" };
  return followup(d, ctx);
}
function followup(d: RouteDecision, ctx: { blockId: string | null; coachSessionOpen: boolean }): RouteDecision {
  if (d.route === "clarify" && ["unclear", "low_confidence", "model_output_invalid"].includes(d.reason_code) && ctx.coachSessionOpen && ctx.blockId)
    return { ...d, route: "coach", reason_code: "coach_help", decided_by: "rule", rule_id: "coach_followup" };
  return d;
}

// ---------- shared text checks ----------
export const CAUSAL = /\b(causes?|caused|causing|drives?|drove|leads? to|led to|results? in|resulted in|guarantees?|proves?|proven to|will (improve|increase|raise|boost))\b/i;

/** Numbers in free text, ignoring IDs (Q04, REC_02, SRC_001, T01, P01) and dates. */
export function numbersIn(text: string): string[] {
  const clean = text
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ")
    .replace(/\b[A-Z]{1,4}_?\d+\b/g, " ")
    .replace(/\b(1|2|3|4|5)\s*(to|-|–)\s*5\b/g, " ");
  // Digits joined by thousands separators are one number: "1,450.45" -> "1450.45".
  return [...clean.matchAll(/-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d+(?:\.\d+)?/g)].map((m) => m[0]!.replace(/,/g, ""));
}
/** Every number in `text` must appear among `allowed` (exact, or equal after rounding to 1 decimal). */
export function unsupportedNumbers(text: string, allowed: (string | number)[]): string[] {
  const vals = allowed.map((v) => Number(v)).filter((n) => Number.isFinite(n));
  return numbersIn(text).filter((s) => {
    const n = Math.abs(Number(s));
    return !vals.some((v) => Math.abs(v) === n || Math.round(Math.abs(v) * 10) / 10 === n);
  });
}
/** Collect every primitive value in a JSON-ish structure. */
export function valuesOf(x: unknown, out: (string | number)[] = []): (string | number)[] {
  if (x === null || x === undefined) return out;
  if (typeof x === "number") out.push(x);
  else if (typeof x === "string") {
    out.push(x);
    for (const n of x.match(/-?\d+(?:\.\d+)?/g) ?? []) out.push(n);
  } else if (Array.isArray(x)) x.forEach((v) => valuesOf(v, out));
  else if (typeof x === "object") Object.values(x as object).forEach((v) => valuesOf(v, out));
  return out;
}

// ---------- coach ----------
export type CoachStage = "prepare" | "run" | "record";
const STAGES: CoachStage[] = ["prepare", "run", "record"];
export const COACH_TURN_LIMIT = 12;
export function nextStage(cur: CoachStage, proposed: unknown): CoachStage {
  const p = STAGES.includes(proposed as CoachStage) ? (proposed as CoachStage) : cur;
  return STAGES.indexOf(p) >= STAGES.indexOf(cur) ? p : cur;
}
const HR_WORDS = /\b(health|medical|sick|injur(y|ed)|mental health|harass\w*|discriminat\w*|lawsuit|sue|fir(e|ed|ing)|terminat\w*|warning letter|performance improvement plan|\bPIP\b)\b/i;
const URGENT_WORDS = /\b(self[- ]?harm|suicid\w*|kill (myself|himself|herself|themselves)|in danger)\b/i;
export type CoachRule = "out_of_block" | "escalate_hr" | "escalate_urgent";
/** out_of_block only for a step code from a different plan; codes of this plan's own steps are allowed. */
export function coachPreRule(message: string, blockId: string, planBlockIds: string[] = []): CoachRule | null {
  const ids = [...message.toUpperCase().matchAll(/\b([A-Z]{2,4}_\d{2})\b/g)].map((m) => m[1]!);
  const allowed = new Set([blockId, ...planBlockIds].map((x) => x.toUpperCase()));
  if (ids.some((id) => !allowed.has(id))) return "out_of_block";
  if (URGENT_WORDS.test(message)) return "escalate_urgent";
  if (HR_WORDS.test(message)) return "escalate_hr";
  return null;
}
export function coachFixed(code: CoachRule | "turn_limit" | "fallback", blockName: string, instructions = ""): string {
  switch (code) {
    case "out_of_block":
      return `I can only help with ${blockName} right now. To work on another block, select it in your plan. To ask why a block was recommended, ask about the evidence. To see your team's numbers, ask a data question.`;
    case "escalate_hr":
      return `This is something to talk through with your HR partner before you act. I can keep helping you with ${blockName} when you're ready.`;
    case "escalate_urgent":
      return "If someone may be in danger, contact your HR partner or emergency services right away. Your company's Employee Assistance Program can also help.";
    case "turn_limit":
      return "We've covered a lot for this block. Use End session to save your notes, or start a new session to keep going.";
    case "fallback":
      return `Here are the steps for ${blockName}:\n${instructions}`;
  }
}
export const COACH_FIELDS = ["block_id", "name", "q12_item", "objective", "actor", "instructions", "duration_minutes", "cadence", "measurement", "risk_notes", "decision", "signal", "stage", "turn_count"];
export function coachValidators(out: unknown, ctx: { blockId: string; contextValues: (string | number)[] }) {
  const o = (out ?? {}) as { status?: unknown; stage?: unknown; reply?: unknown; used_fields?: unknown };
  const reply = typeof o.reply === "string" ? o.reply : "";
  const used = Array.isArray(o.used_fields) ? o.used_fields : null;
  const otherIds = [...reply.toUpperCase().matchAll(/\b([A-Z]{2,4}_\d{2})\b/g)].map((m) => m[1]!).filter((id) => id !== ctx.blockId);
  const bad = unsupportedNumbers(reply, ctx.contextValues);
  return [
    { name: "a_schema", pass: ["answer", "out_of_block", "escalate_hr"].includes(o.status as string) && STAGES.includes(o.stage as CoachStage) && !!reply && !!used && (o as { notes?: unknown }).notes !== null && ((o as { notes?: unknown }).notes === undefined || Array.isArray((o as { notes?: unknown }).notes)) },
    { name: "b_length", pass: reply.split(/\s+/).filter(Boolean).length <= 150 },
    { name: "c_block_scope", pass: otherIds.length === 0, detail: otherIds.join(", ") },
    { name: "d_numbers", pass: bad.length === 0, detail: bad.join(", ") },
    { name: "e_claim", pass: !CAUSAL.test(reply) },
    { name: "f_used_fields", pass: !!used && used.every((f) => COACH_FIELDS.includes(String(f))) },
  ];
}

// ---------- evidence ----------
export type EvidenceItem = { block_id: string | null; insight: string; evidence: string; source_ids: string[]; explanation: string; coverage: "supported" | "partial" | "none" };
export function evidenceChecks(out: unknown, ctx: { packetSourceIds: string[]; tableSourceIds: string[]; packetValues: (string | number)[]; mode: string; planOrder: string[] }) {
  const o = (out ?? {}) as { mode?: unknown; items?: unknown };
  const items = Array.isArray(o.items) ? (o.items as EvidenceItem[]) : [];
  // Coverage "none" means nothing supports the claim, so nothing may be cited.
  for (const i of items) if (i && i.coverage === "none") i.source_ids = [];
  const shapeOk =
    ["plan", "block", "question", "results"].includes(o.mode as string) &&
    items.length > 0 &&
    items.every((i) => typeof i.insight === "string" && typeof i.evidence === "string" && typeof i.explanation === "string" && Array.isArray(i.source_ids) && ["supported", "partial", "none"].includes(i.coverage));
  const text = items.map((i) => `${i.insight} ${i.evidence} ${i.explanation}`).join(" ");
  const cited = items.flatMap((i) => i.source_ids ?? []);
  const inlineCited = [...text.matchAll(/\[(SRC_\d+)\]/g)].map((m) => m[1]!);
  const allCited = [...new Set([...cited, ...inlineCited])];
  const badIds = allCited.filter((id) => !ctx.packetSourceIds.includes(id) || !ctx.tableSourceIds.includes(id));
  const badNums = unsupportedNumbers(text, ctx.packetValues);
  const orderOk = ctx.mode !== "plan" || JSON.stringify(items.map((i) => i.block_id)) === JSON.stringify(ctx.planOrder);
  return [
    { name: "schema", pass: shapeOk && orderOk, detail: orderOk ? "" : "plan items out of order" },
    { name: "evidence", pass: badIds.length === 0, detail: badIds.join(", ") || "all cited IDs approved" },
    { name: "claim", pass: !CAUSAL.test(text), detail: "no causal wording" },
    { name: "numbers", pass: badNums.length === 0, detail: badNums.join(", ") },
    { name: "privacy", pass: !/\bE\d{4}\b/.test(text), detail: "no employee IDs" },
  ];
}
