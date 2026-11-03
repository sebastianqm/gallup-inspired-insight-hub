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
};
export type Edge = { from_block_id: string; to_block_id: string };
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
export const REPORTABLE_CYCLES = 10;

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

export function eligibleBlocks(blocks: Block[], _edges: Edge[], ctx: TeamContext, now = Date.now()): Block[] {
  return blocks.filter((b) => {
    if (!availableBlock(b, now)) return false;
    if (b.q12_item !== ctx.focusItem && b.q12_item !== "any") return false;
    const el = b.eligibility_rules ?? {};
    if (typeof el.focus_item === "string" && el.focus_item !== ctx.focusItem) return false;
    if (typeof el.min_respondents === "number" && ctx.respondents < el.min_respondents) return false;
    const ex = b.exclusion_rules ?? {};
    if (typeof ex.team_size_below === "number" && ctx.headcount < ex.team_size_below) return false;
    // A block with no graph edges is still eligible: it can run as a single-block plan.
    return true;
  });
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

/** Build a 1 to 3 block sequence that follows the Action Graph and ends with FUP_01 when possible. */
export function buildSequence(scored: Scored[], edges: Edge[]): string[] {
  const ids = new Set(scored.map((s) => s.block_id));
  const byScore = [...scored].sort((a, b) => b.score_final - a.score_final || a.block_id.localeCompare(b.block_id));
  const start = byScore.find((s) => s.score_relevance === 1) ?? byScore[0];
  if (!start) return [];
  const seq = [start.block_id];
  while (seq.length < 3) {
    const last = seq[seq.length - 1]!;
    if (last === "FUP_01") break;
    const next = edges.filter((e) => e.from_block_id === last && ids.has(e.to_block_id) && !seq.includes(e.to_block_id)).map((e) => e.to_block_id);
    if (!next.length) break;
    if (next.includes("FUP_01")) {
      seq.push("FUP_01");
      break;
    }
    const best = byScore.find((s) => next.includes(s.block_id))!;
    seq.push(best.block_id);
  }
  return seq;
}

export function isEdge(edges: Edge[], a: string, b: string) {
  return edges.some((e) => e.from_block_id === a && e.to_block_id === b);
}

/** Active, eligible blocks that keep the sequence valid on the graph at this position. */
export function replacementOptions(seq: string[], position: number, eligible: Block[], edges: Edge[]): Block[] {
  const prev = seq[position - 1];
  const next = seq[position + 1];
  return eligible.filter(
    (b) =>
      b.block_id !== seq[position] &&
      !seq.includes(b.block_id) &&
      (!prev || isEdge(edges, prev, b.block_id)) &&
      (!next || isEdge(edges, b.block_id, next)),
  );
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
}): ValidatorResult[] {
  const { seq, role, blocks, eligible, edges, sourceIds, rationale, ctx } = input;
  const known = new Set(blocks.map((b) => b.block_id));
  const elig = new Set(eligible.map((b) => b.block_id));
  const res: ValidatorResult[] = [];
  res.push({ name: "schema", pass: seq.length >= 1 && seq.length <= 3 && seq.every((s) => known.has(s)), detail: `${seq.length} blocks` });
  res.push({ name: "access", pass: role === "Manager", detail: `role ${role}` });
  res.push({ name: "eligibility", pass: seq.every((s) => elig.has(s)) });
  res.push({ name: "graph", pass: seq.every((s, i) => i === 0 || isEdge(edges, seq[i - 1]!, s)) });
  const cited = seq.flatMap((s) => blocks.find((b) => b.block_id === s)?.evidence_source_ids ?? []);
  res.push({ name: "evidence", pass: cited.every((c) => sourceIds.includes(c)), detail: cited.join(", ") || "no citations" });
  res.push({ name: "claim", pass: !CAUSAL.test(rationale), detail: "no causal wording" });
  res.push({ name: "privacy", pass: !ctx.suppressed && ctx.respondents >= MIN_RESPONDENTS, detail: `${ctx.respondents} respondents` });
  return res;
}

export function blockEffects(rows: { block_id: string; delta: number }[]) {
  const map = new Map<string, number[]>();
  for (const r of rows) map.set(r.block_id, [...(map.get(r.block_id) ?? []), r.delta]);
  return [...map.entries()].map(([block_id, ds]) => ({
    block_id,
    cycles: ds.length,
    mean_delta: Math.round((ds.reduce((a, b) => a + b, 0) / ds.length) * 10) / 10,
    reportable: ds.length >= REPORTABLE_CYCLES,
  }));
}

export type PlanCheck = { name: string; pass: boolean; hard: boolean; detail: string };
export const MAX_PLAN_BLOCKS = 3;

/** Live checks for a manager-edited sequence. Hard checks must pass before the plan can be saved. */
export function checkManagerSequence(seq: string[], eligibleIds: string[], edges: Edge[]): PlanCheck[] {
  const broken = seq.flatMap((s, i) => (i > 0 && !isEdge(edges, seq[i - 1]!, s) ? [`${seq[i - 1]} → ${s}`] : []));
  const notElig = seq.filter((s) => !eligibleIds.includes(s));
  return [
    { name: "size", hard: true, pass: seq.length >= 1 && seq.length <= MAX_PLAN_BLOCKS, detail: `${seq.length} of 1–${MAX_PLAN_BLOCKS} blocks` },
    { name: "unique", hard: true, pass: new Set(seq).size === seq.length, detail: "each block used once" },
    { name: "eligibility", hard: true, pass: notElig.length === 0, detail: notElig.length ? `not eligible: ${notElig.join(", ")}` : "all blocks eligible for this team" },
    { name: "graph", hard: true, pass: broken.length === 0, detail: broken.length ? `not linked: ${broken.join(", ")}` : "every step follows the Action Graph" },
    { name: "followup", hard: false, pass: seq.length > 0 && seq[seq.length - 1]!.startsWith("FUP"), detail: "plan ends with a follow-up block" },
  ];
}
