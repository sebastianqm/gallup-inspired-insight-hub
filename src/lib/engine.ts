/*!
 * Project author: Juan Sebastian Martinez Quintero.
 * GWU (The George Washington University) project for Gallup.
 * Academic supervisor: Johnston Hall (jphall@gwu.edu).
 * Co-participants: Henry Polk, Sneha Pisal, Sowmya Vara.
 * Copyright (c) 2026 Juan Sebastian Martinez Quintero, original contributions only.
 * Third-party and generated code retain their own licenses. See LICENSE and NOTICE.
 */
import { DEFAULT_EVIDENCE_SD, MIN_EVIDENCE_RESULTS, evidenceLevel } from "./evidence.rules";
// Deterministic recommendation engine. No AI in here: the AI never invents or scores actions.
import { availableBlock } from "./maturity.rules";

export type Rules = {
  focus_item?: string;
  min_respondents?: number;
  team_size_below?: number;
  optional?: boolean;
  requires_prior_any?: string[];
  requires_in_plan_any?: string[];
  measurement_window_weeks?: number;
};
export type Block = {
  block_id: string;
  name: string;
  q12_item: string;
  duration_minutes: number | null;
  evidence_source_ids: string[];
  eligibility_rules: Rules;
  exclusion_rules: Rules;
  status: string;
  maturity?: string;
  trial_ends_at?: string | null;
  actor?: string | null;
  measurement?: string | null;
  evidence_strength?: string | null;
};
export type Edge = { from_block_id: string; to_block_id: string; /** Suggested by the block agent, not yet a catalog link. Valid in plans; at most one per plan. */ trial?: boolean };
/** lowestItems: the team's lowest Q12 items (Basic Needs priority rule). completedRecent: blocks the team completed in the last 90 days. */
export type TeamContext = { focusItem: string; respondents: number; headcount: number; suppressed: boolean; lowestItems?: string[]; completedRecent?: string[] };
export type Scored = {
  block_id: string;
  score_relevance: number;
  score_evidence: number;
  score_effort: number;
  score_learned: number;
  score_final: number;
};
export type ValidatorResult = { name: string; pass: boolean; detail?: string };

export const WEIGHTS = { relevance: 0.4, evidence: 0.3, effort: 0.2, learned: 0.1 } as const;
export const VALIDATOR_ORDER = ["schema", "access", "eligibility", "graph", "evidence", "claim", "privacy"] as const;
export const MIN_RESPONDENTS = 5;
/** Results needed before an effect is reported (the shared evidence rule in evidence.rules.ts). */
export const REPORTABLE_CYCLES = MIN_EVIDENCE_RESULTS;
/** Weight of past connection strength when ranking the next block. */
export const STRENGTH_WEIGHT = 0.1;
export type StrengthOf = (from: string, to: string) => number;
/** Best strength from any block already in the plan that links (catalog or trial) to `to`. */
export function bestStrength(seq: string[], to: string, edges: Edge[], strengthOf?: StrengthOf): { from: string | null; strength: number } {
  if (!strengthOf) return { from: null, strength: 0 };
  let best: { from: string | null; strength: number } = { from: null, strength: 0 };
  let seen = false;
  for (const e of edges) {
    if (e.to_block_id !== to || !seq.includes(e.from_block_id)) continue;
    const v = strengthOf(e.from_block_id, to);
    if (!seen || v > best.strength) { best = { from: e.from_block_id, strength: v }; seen = true; }
  }
  return best;
}
/** A recommended plan may use at most one trial connection suggested by the block agent. */
export const MAX_TRIAL_LINKS = 1;

/** Transitive reachability: is `target` reachable from any block in `from` through 'next' edges? */
export function reachable(edges: Edge[], from: string[], target: string): boolean {
  const seen = new Set(from);
  const queue = [...from];
  while (queue.length) {
    const cur = queue.pop()!;
    for (const e of edges) {
      if (e.from_block_id !== cur) continue;
      if (e.to_block_id === target) return true;
      if (!seen.has(e.to_block_id)) {
        seen.add(e.to_block_id);
        queue.push(e.to_block_id);
      }
    }
  }
  return false;
}

/**
 * Every active block the team may use in a plan (team-level gates only: availability,
 * min_respondents and team_size_below). Only blocks passing canStartBlock() may open a plan;
 * the rest can join later through a 'next' edge from an earlier block in the same plan.
 */
export function eligibleBlocks(blocks: Block[], _edges: Edge[], ctx: TeamContext, now = Date.now()): Block[] {
  return blocks.filter((b) => {
    if (!availableBlock(b, now)) return false;
    const el = b.eligibility_rules ?? {};
    if (typeof el.min_respondents === "number" && ctx.respondents < el.min_respondents) return false;
    const ex = b.exclusion_rules ?? {};
    if (typeof ex.team_size_below === "number" && ctx.headcount < ex.team_size_below) return false;
    // A block with no graph edges is still eligible: it can run as a single-block plan.
    return true;
  });
}

/** A block can start a plan only when it targets the team's focus item (or any item) and is not an optional add-on. */
export function canStartBlock(b: Block, ctx: TeamContext): boolean {
  if (b.q12_item !== ctx.focusItem && b.q12_item !== "any") return false;
  const el = b.eligibility_rules ?? {};
  if (typeof el.focus_item === "string" && el.focus_item !== ctx.focusItem) return false;
  if (el.optional === true) return false;
  return true;
}

const EVIDENCE_RANK: Record<string, number> = { strong: 0, moderate: 1, limited: 2 };
const evidenceRank = (b: Block | undefined) => EVIDENCE_RANK[b?.evidence_strength ?? ""] ?? 3;

/** Shared ranking: Basic Needs first when required, then final score, then evidence strength, then block id. */
export function compareScored(byId: Map<string, Block>, basicFirst: boolean) {
  return (a: Scored, b: Scored): number => {
    if (basicFirst) {
      const ab = isBasicNeeds(byId.get(a.block_id)?.q12_item) ? 1 : 0;
      const bb = isBasicNeeds(byId.get(b.block_id)?.q12_item) ? 1 : 0;
      if (ab !== bb) return bb - ab;
    }
    return b.score_final - a.score_final || evidenceRank(byId.get(a.block_id)) - evidenceRank(byId.get(b.block_id)) || a.block_id.localeCompare(b.block_id);
  };
}

/** Learned score from plan history: 0.5 with no comparable outcomes; otherwise outcome-weighted, shrinking toward 0.5 while observations are few. */
export function learnedScore(avgChange: number | null, outcomes: number): number {
  if (!outcomes || avgChange === null) return 0.5;
  const clamped = Math.max(-0.5, Math.min(0.5, avgChange / 0.4));
  return Math.round((0.5 + clamped * (outcomes / (outcomes + 3))) * 1000) / 1000;
}

export type BlockHistoryStat = { times_in_plans: number; completed: number; partial: number; not_done: number; outcomes: number; avg_change: number | null };
/** One short, non-causal history sentence for the plan explanation (claim validator still applies). */
export function historySentence(blockId: string, focusItem: string, stat?: BlockHistoryStat): string {
  if (!stat || !stat.times_in_plans) return `No past ${focusItem} results for ${blockId} yet.`;
  const total = stat.completed + stat.partial + stat.not_done;
  const pct = total ? Math.round((stat.completed / total) * 100) : 0;
  const base = `History: ${blockId} was in ${stat.times_in_plans} past ${focusItem} plans, completed ${pct}% of the time`;
  // No comparable result yet: never print "average change 0", which would read as a real result.
  if (!stat.outcomes || stat.avg_change === null) return `${base}; no comparable ${focusItem} result yet.`;
  const avg = (stat.avg_change >= 0 ? "+" : "") + stat.avg_change.toFixed(2);
  return `${base}, average ${focusItem} change ${avg} (observed after these plans).`;
}

export function scoreBlock(b: Block, focusItem: string, sourceIds: string[], learned = 0): Scored {
  const r = b.q12_item === focusItem ? 1 : 0;
  const ids = b.evidence_source_ids ?? [];
  const e = ids.length ? ids.filter((i) => sourceIds.includes(i)).length / ids.length : 0;
  const f = Math.max(0, 1 - (b.duration_minutes ?? 60) / 60);
  const final = WEIGHTS.relevance * r + WEIGHTS.evidence * e + WEIGHTS.effort * f + WEIGHTS.learned * learned;
  const round = (n: number) => Math.round(n * 1000) / 1000;
  return {
    block_id: b.block_id,
    score_relevance: round(r),
    score_evidence: round(e),
    score_effort: round(f),
    score_learned: round(learned),
    score_final: round(final),
  };
}

const isBasicNeeds = (item: string | undefined) => item === "Q01" || item === "Q02";

/** Strict plan-rule check used to trim a built sequence: prior and in-plan requirements must hold within the plan itself. */
function strictRulesOk(id: string, plan: string[], byId: Map<string, Block>, completedRecent: string[]): boolean {
  const el = byId.get(id)?.eligibility_rules ?? {};
  if (Array.isArray(el.requires_prior_any) && el.requires_prior_any.length && !el.requires_prior_any.some((r) => plan.includes(r) || completedRecent.includes(r))) return false;
  if (Array.isArray(el.requires_in_plan_any) && el.requires_in_plan_any.length && !el.requires_in_plan_any.some((r) => plan.includes(r))) return false;
  return true;
}

/**
 * Build a 1 to 3 library-block sequence that follows the Action Graph.
 * Follow-up is NOT a block: every plan gets a fixed system Follow-up step after its blocks.
 * Rules: the first block is never an optional add-on; later blocks must be reachable by a 'next'
 * edge from an earlier block in the plan; requires_prior_any / requires_in_plan_any are enforced;
 * Basic Needs blocks rank first when Q01 or Q02 is among the team's lowest items.
 */
export function buildSequence(scored: Scored[], edges: Edge[], blocks: Block[] = [], ctx?: TeamContext, strengthOf?: StrengthOf): string[] {
  const ids = new Set(scored.map((s) => s.block_id));
  const byId = new Map(blocks.map((b) => [b.block_id, b]));
  const completedRecent = ctx?.completedRecent ?? [];
  const basicFirst = (ctx?.lowestItems ?? []).some(isBasicNeeds);
  const byScore = [...scored].sort(compareScored(byId, basicFirst));
  // Only a focus-item block may open the plan; with none available there is no plan.
  const startCtx = ctx ?? { focusItem: "", respondents: 0, headcount: 0, suppressed: false };
  // A starter must also pass its own rules: requires_prior_any needs a block the team completed
  // in the last 90 days; requires_in_plan_any needs one listed block available and linked from it.
  // If the best-scoring starter fails, the next one is tried.
  const startOk = (id: string): boolean => {
    const b = byId.get(id);
    if (!b || !canStartBlock(b, startCtx)) return false;
    const el = b.eligibility_rules ?? {};
    if (Array.isArray(el.requires_prior_any) && el.requires_prior_any.length && !el.requires_prior_any.some((r) => completedRecent.includes(r))) return false;
    if (Array.isArray(el.requires_in_plan_any) && el.requires_in_plan_any.length && !el.requires_in_plan_any.some((r) => ids.has(r) && r !== id && reachable(edges, [id], r))) return false;
    return true;
  };
  const start = byScore.find((s) => startOk(s.block_id));
  if (!start) return [];
  const seq = [start.block_id];
  let trialsUsed = 0;
  while (seq.length < MAX_PLAN_BLOCKS) {
    const next = [...new Set(edges.filter((e) => seq.includes(e.from_block_id) && ids.has(e.to_block_id) && !seq.includes(e.to_block_id)).map((e) => e.to_block_id))];
    const candidates = next.filter((id) => {
      const el = byId.get(id)?.eligibility_rules ?? {};
      if (Array.isArray(el.requires_prior_any) && el.requires_prior_any.length && !el.requires_prior_any.some((r) => seq.includes(r) || completedRecent.includes(r))) return false;
      if (Array.isArray(el.requires_in_plan_any) && el.requires_in_plan_any.length) {
        const inPlan = el.requires_in_plan_any.some((r) => seq.includes(r));
        const canFollow = el.requires_in_plan_any.some((r) => ids.has(r) && !seq.includes(r) && reachable(edges, [id], r));
        if (!inPlan && !canFollow) return false;
      }
      // Trial links are valid, but a plan may use at most one: joining this block through a
      // trial link counts when no direct catalog edge reaches it from the plan so far.
      const direct = edges.filter((e) => seq.includes(e.from_block_id) && e.to_block_id === id);
      const viaTrial = direct.length > 0 && direct.every((e) => e.trial === true);
      if (viaTrial && trialsUsed >= MAX_TRIAL_LINKS) return false;
      return true;
    });
    // Rank valid candidates by score_final + 0.1 x best past connection strength (0 without evidence).
    const ranked = byScore.filter((s) => candidates.includes(s.block_id)).map((s) => ({ ...s, score_final: s.score_final + STRENGTH_WEIGHT * bestStrength(seq, s.block_id, edges, strengthOf).strength })).sort(compareScored(byId, basicFirst));
    const best = ranked[0];
    if (!best) break;
    const direct = edges.filter((e) => seq.includes(e.from_block_id) && e.to_block_id === best.block_id);
    if (direct.length > 0 && direct.every((e) => e.trial === true)) trialsUsed += 1;
    seq.push(best.block_id);
  }
  // Trim trailing blocks whose in-plan requirement ended up unmet.
  while (seq.length > 1 && !strictRulesOk(seq[seq.length - 1]!, seq, byId, completedRecent)) seq.pop();
  return seq;
}

export function isEdge(edges: Edge[], a: string, b: string) {
  return edges.some((e) => e.from_block_id === a && e.to_block_id === b);
}

/** Trial connections a sequence relies on: steps reachable only through agent-suggested (non-catalog) links. */
export function trialLinksIn(seq: string[], edges: Edge[]): { from: string; to: string }[] {
  const out: { from: string; to: string }[] = [];
  for (let i = 1; i < seq.length; i++) {
    const direct = edges.filter((e) => seq.slice(0, i).includes(e.from_block_id) && e.to_block_id === seq[i]);
    if (direct.length && direct.every((e) => e.trial === true)) out.push({ from: direct[0]!.from_block_id, to: seq[i]! });
  }
  return out;
}

/** Active, eligible blocks that keep the sequence valid on the graph at this position. Position 0 must be a plan starter. */
export function replacementOptions(seq: string[], position: number, eligible: Block[], edges: Edge[], ctx?: TeamContext): Block[] {
  const earlier = seq.slice(0, position);
  const later = seq.slice(position + 1);
  return eligible.filter((b) => {
    if (b.block_id === seq[position] || seq.includes(b.block_id)) return false;
    if (position === 0 && (ctx?.focusItem ? !canStartBlock(b, ctx) : b.eligibility_rules?.optional === true)) return false;
    if (earlier.length && !reachable(edges, earlier, b.block_id)) return false;
    if (later.length && !later.every((l) => reachable(edges, [b.block_id], l) || reachable(edges, earlier, l))) return false;
    return true;
  });
}

const CAUSAL = /\b(causes?|caused|causing|guarantees?|proves?)\b/i;

export function runValidators(input: {
  seq: string[];
  role: string;
  blocks: Block[];
  eligible: Block[];
  edges: Edge[];
  sourceIds: string[];
  rationale: string;
  ctx: TeamContext;
  sizeException?: boolean;
}): ValidatorResult[] {
  const { seq, role, blocks, eligible, edges, sourceIds, rationale, ctx } = input;
  const known = new Set(blocks.map((b) => b.block_id));
  const elig = new Set(eligible.map((b) => b.block_id));
  const res: ValidatorResult[] = [];
  res.push({ name: "schema", pass: planSizeOk(seq.length, input.sizeException) && seq.every((s) => known.has(s)), detail: `${seq.length} blocks` });
  res.push({ name: "access", pass: role === "Manager", detail: `role ${role}` });
  res.push({ name: "eligibility", pass: seq.every((s) => elig.has(s)) });
  res.push({ name: "graph", pass: seq.every((s, i) => i === 0 || reachable(edges, seq.slice(0, i), s)), detail: "every later step is reachable from an earlier one" });
  res.push({ name: "plan_rules", pass: checkManagerSequence(seq, [...elig], edges, blocks, ctx, { sizeException: input.sizeException ?? false }).filter((c) => c.hard).every((c) => c.pass), detail: "size, uniqueness, prior/in-plan and add-on rules" });
  const cited = seq.flatMap((s) => blocks.find((b) => b.block_id === s)?.evidence_source_ids ?? []);
  res.push({ name: "evidence", pass: cited.every((c) => sourceIds.includes(c)), detail: cited.join(", ") || "no citations" });
  res.push({ name: "claim", pass: !CAUSAL.test(rationale), detail: "no causal wording" });
  res.push({ name: "privacy", pass: !ctx.suppressed && ctx.respondents >= MIN_RESPONDENTS, detail: `${ctx.respondents} respondents` });
  return res;
}

export function blockEffects(rows: { block_id: string; delta: number }[], sd: number = DEFAULT_EVIDENCE_SD) {
  const map = new Map<string, number[]>();
  for (const r of rows) map.set(r.block_id, [...(map.get(r.block_id) ?? []), r.delta]);
  return [...map.entries()].map(([block_id, ds]) => ({
    block_id,
    cycles: ds.length,
    mean_delta: Math.round((ds.reduce((a, b) => a + b, 0) / ds.length) * 10) / 10,
    reportable: ds.length >= REPORTABLE_CYCLES,
    evidence: evidenceLevel(ds.length, ds.reduce((a, b) => a + b, 0) / ds.length, sd).label,
  }));
}

export type PlanCheck = { name: string; pass: boolean; hard: boolean; detail: string };
export const MAX_PLAN_BLOCKS = 3;
export const EXCEPTION_PLAN_BLOCKS = 5;
/** 1 to 3 blocks; 5 only with a manager-marked exception and a written reason; never 4. */
export function planSizeOk(len: number, sizeException = false): boolean {
  return len >= 1 && (len <= MAX_PLAN_BLOCKS || (sizeException && len === EXCEPTION_PLAN_BLOCKS));
}

/**
 * Live checks for a manager-edited sequence. Hard checks must pass before the plan can be saved.
 * Follow-up is a fixed system step, not a block, so it is never part of the sequence.
 */
export function checkManagerSequence(seq: string[], eligibleIds: string[], edges: Edge[], blocks: Block[] = [], ctx?: TeamContext, opts?: { sizeException?: boolean }): PlanCheck[] {
  const byId = new Map(blocks.map((b) => [b.block_id, b]));
  const completedRecent = ctx?.completedRecent ?? [];
  const broken = seq.flatMap((s, i) => (i > 0 && !reachable(edges, seq.slice(0, i), s) ? [`${s} (step ${i + 1})`] : []));
  const notElig = seq.filter((s) => !eligibleIds.includes(s));
  const priorBad = seq.filter((s, i) => {
    const r = byId.get(s)?.eligibility_rules?.requires_prior_any;
    return Array.isArray(r) && r.length > 0 && !r.some((x) => seq.slice(0, i).includes(x) || completedRecent.includes(x));
  });
  const inPlanBad = seq.filter((s) => {
    const r = byId.get(s)?.eligibility_rules?.requires_in_plan_any;
    return Array.isArray(r) && r.length > 0 && !r.some((x) => seq.includes(x));
  });
  const firstBlock = byId.get(seq[0] ?? "");
  const firstOk = !seq.length || !ctx?.focusItem || (firstBlock ? canStartBlock(firstBlock, ctx) : false);
  const optionalFirst = seq.length > 0 && byId.get(seq[0]!)?.eligibility_rules?.optional === true;
  const basicNeeded = (ctx?.lowestItems ?? []).some(isBasicNeeds);
  const basicOk = !basicNeeded || isBasicNeeds(ctx?.focusItem) || isBasicNeeds(byId.get(seq[0] ?? "")?.q12_item);
  return [
    { name: "size", hard: true, pass: planSizeOk(seq.length, opts?.sizeException), detail: `${seq.length} of 1–${MAX_PLAN_BLOCKS} blocks${opts?.sizeException ? ` (exception allows ${EXCEPTION_PLAN_BLOCKS})` : ""}` },
    { name: "first_focus", hard: true, pass: firstOk, detail: firstOk ? "the first block targets the focus area" : `${seq[0]} cannot start a plan for ${ctx?.focusItem ?? "this area"}` },
    { name: "unique", hard: true, pass: new Set(seq).size === seq.length, detail: "each block used once" },
    { name: "eligibility", hard: true, pass: notElig.length === 0, detail: notElig.length ? `not eligible: ${notElig.join(", ")}` : "all blocks eligible for this team" },
    { name: "graph", hard: true, pass: broken.length === 0, detail: broken.length ? `not reachable from an earlier step: ${broken.join(", ")}` : "every step follows the Action Graph" },
    { name: "requires_prior", hard: true, pass: priorBad.length === 0, detail: priorBad.length ? `needs an earlier block first: ${priorBad.join(", ")}` : "prior-block requirements met" },
    { name: "requires_in_plan", hard: true, pass: inPlanBad.length === 0, detail: inPlanBad.length ? `needs a companion block in the same plan: ${inPlanBad.join(", ")}` : "in-plan requirements met" },
    { name: "optional_first", hard: true, pass: !optionalFirst, detail: optionalFirst ? `${seq[0]} is an add-on and cannot start a plan` : "the first block can start a plan" },
    { name: "basic_needs_first", hard: false, pass: basicOk, detail: basicOk ? "Basic Needs priority respected" : "Q01 or Q02 is among the team's lowest items — start with Basic Needs" },
  ];
}
