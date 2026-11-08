import { canStartBlock, reachable, type Block, type Edge } from "./engine";
export const HR_ACTIONS = ["plan_reviewed", "progress_checked", "nudge_sent", "followup_reviewed", "support_offered"] as const;
export function canReviewPlan(p: { status: string; is_simulated?: boolean }) {
  return !p.is_simulated && !["completed", "removed"].includes(p.status);
}
export function visibleFollowup<T extends { comparable: boolean; n_baseline: number | null; n_pulse: number | null; baseline_score: number | null; pulse_score: number | null; delta: number | null; reference_wave_score: number | null; reference_delta: number | null }>(f: T | null) {
  if (!f) return null;
  const safe = f.comparable && Number(f.n_baseline ?? 0) >= 5 && Number(f.n_pulse ?? 0) >= 5;
  return safe ? f : { ...f, comparable: false, baseline_score: null, pulse_score: null, delta: null, reference_wave_score: null, reference_delta: null };
}
export function validateEscalation(action: string, detail: string) {
  if ((action === "escalation_received" || action === "escalation_declined") && !detail.trim()) throw new Error("An item or reason is required.");
}
export function simulatedSequenceValid(p: { focus_item: string | null; size_exception: boolean; plan_blocks: { block_id: string; replaced_by_block_id: string | null; position: number; decision: string }[] }, blocks: Block[], edges: Edge[]) {
  const seq = [...p.plan_blocks].filter(b => b.decision !== "removed").sort((a, b) => a.position - b.position).map(b => b.replaced_by_block_id ?? b.block_id);
  return ((seq.length >= 1 && seq.length <= 3) || (seq.length === 5 && p.size_exception)) && new Set(seq).size === seq.length &&
    seq.every((id, i) => {
      const b = blocks.find(b => b.block_id === id);
      return b?.status === "active" && (i === 0 ? canStartBlock(b, { focusItem: p.focus_item ?? "", respondents: 5, headcount: 5, suppressed: false }) : reachable(edges, seq.slice(0, i), id));
    });
}

export type HistoryPlan = {
  plan_id: string;
  status: string;
  decision?: string | null;
  is_simulated?: boolean | null;
  created_at: string;
  closed_at: string | null;
  plan_followups: { comparable: boolean; delta: number | null; n_pulse: number | null; pulse_score?: number | null } | null;
};
/** Change direction: round to 2 decimals first (half away from zero); above 0.00 is Up, 0.00 is Flat, below is Down. */
export function changeDirection(delta: number | null): "up" | "flat" | "down" | null {
  if (delta === null || delta === undefined) return null;
  const r = (Math.sign(delta) * Math.round(Math.abs(delta) * 100)) / 100;
  return r > 0 ? "up" : r < 0 ? "down" : "flat";
}
/** Closed history: completed or removed plans, plus every simulated plan; newest closing date first (closed_at, else created_at). */
export function closedPlans<T extends HistoryPlan>(plans: T[]): T[] {
  return plans
    .filter((p) => ["completed", "removed"].includes(p.status) || !!p.is_simulated)
    .sort((a, b) => String(b.closed_at ?? b.created_at).localeCompare(String(a.closed_at ?? a.created_at)));
}
/** A follow-up result is visible only when comparable with at least 5 pulse answers. */
export function visibleResult(p: HistoryPlan) {
  const fu = p.plan_followups;
  return !!fu && fu.comparable && Number(fu.n_pulse ?? 0) >= 5 && fu.delta !== null;
}
/** Team history summary. Plans without a visible result (deleted, rejected, or fewer than 5 answers) are counted apart. */
export function summarizeHistory(plans: HistoryPlan[]) {
  const closed = closedPlans(plans);
  let up = 0, flat = 0, down = 0, hidden = 0;
  for (const p of closed) {
    if (!visibleResult(p)) { hidden++; continue; }
    const d = changeDirection(p.plan_followups!.delta);
    if (d === "up") up++; else if (d === "down") down++; else flat++;
  }
  const first = closed.at(-1) ?? null;
  const lastClosed = closed.map((p) => p.closed_at).filter((d): d is string => !!d).sort().at(-1) ?? null;
  return {
    total: closed.length,
    firstDate: first ? String(first.created_at).slice(0, 10) : null,
    lastClosed: lastClosed ? lastClosed.slice(0, 10) : null,
    up, flat, down, hidden,
  };
}
export function teamRanPlan(p: { status: string; accepted_at: string | null }) {
  return ["accepted", "in_progress", "completed"].includes(p.status) || (p.status === "removed" && p.accepted_at !== null);
}
export function closureAudit<T extends { plan_id: string; closed_at: string | null; plan_followups: unknown; outcomes: unknown[] }>(plans: T[]) {
  const closed = plans.filter(p => p.closed_at !== null);
  return { closed, older: plans.filter(p => p.closed_at === null), invalid: closed.filter(p => !p.plan_followups || p.outcomes.length !== 1) };
}
type EscalationAction = { id: string; plan_id: string; action: string; detail: string | null; created_at: string };
function escalationDetail(detail: string | null): { escalation_id?: string | undefined; item: string; reason: string } {
  try {
    const value: unknown = JSON.parse(detail ?? "");
    if (value && typeof value === "object") {
      const v = value as Record<string, unknown>;
      return { escalation_id: typeof v["escalation_id"] === "string" ? v["escalation_id"] : undefined, item: typeof v["item"] === "string" ? v["item"] : "", reason: typeof v["reason"] === "string" ? v["reason"] : "" };
    }
  } catch { /* Legacy received items are plain text. */ }
  return { item: detail ?? "", reason: detail ?? "" };
}
/** Pair each received barrier with its latest answer; encoded details never reach presentation. */
export function escalationSummaries<T extends EscalationAction>(actions: T[]) {
  return actions.filter(a => a.action === "escalation_received").map(a => {
    const answer = actions.filter(r => r.plan_id === a.plan_id && ["escalation_resolved", "escalation_declined"].includes(r.action) && escalationDetail(r.detail).escalation_id === a.id).sort((a,b) => b.created_at.localeCompare(a.created_at))[0];
    const { detail: _detail, ...identity } = a;
    return { ...identity, item: escalationDetail(a.detail).item, status: answer ? answer.action === "escalation_resolved" ? "Resolved" : "Declined" : "Waiting for HR", reason: answer ? escalationDetail(answer.detail).reason : null, answeredAt: answer?.created_at ?? null };
  });
}
export function aggregateMemberProgress(rows: { plan_id: string; employee_id: string; kind: string; block_id: string }[]) {
  const counts = new Map<string, { viewed: Set<string>; completed: Set<string> }>();
  for (const r of rows) {
    const c = counts.get(r.plan_id) ?? { viewed: new Set<string>(), completed: new Set<string>() };
    if (r.kind === "viewed") c.viewed.add(r.employee_id);
    if (r.kind === "completed") c.completed.add(`${r.employee_id}:${r.block_id}`);
    counts.set(r.plan_id, c);
  }
  return (planId: string) => ({ viewed: counts.get(planId)?.viewed.size ?? 0, completed: counts.get(planId)?.completed.size ?? 0 });
}
type ConnectionEvent = { kind: string; from_block_id: string; to_block_id: string; created_at: string };
/** Trial links that existed when a plan was made: suggested before `at` and not removed (after that suggestion) before `at`. Catalog edges are excluded. */
export function trialLinksAt(events: ConnectionEvent[], catalog: Edge[], at: string): Edge[] {
  const t = Date.parse(at), key = (e: { from_block_id: string; to_block_id: string }) => `${e.from_block_id}>${e.to_block_id}`;
  const cat = new Set(catalog.map(key)), latest = new Map<string, { s?: number; r?: number; e: ConnectionEvent }>();
  for (const e of events) {
    const ms = Date.parse(e.created_at); if (!(ms < t) || cat.has(key(e))) continue;
    const cur = latest.get(key(e)) ?? { e };
    if (e.kind === "suggested") cur.s = Math.max(cur.s ?? -Infinity, ms);
    if (e.kind === "removed") cur.r = Math.max(cur.r ?? -Infinity, ms);
    latest.set(key(e), cur);
  }
  return [...latest.values()].filter(v => v.s !== undefined && !(v.r !== undefined && v.r > v.s)).map(v => ({ from_block_id: v.e.from_block_id, to_block_id: v.e.to_block_id, trial: true }));
}
/** System Check 12: catalog edges plus trial links valid at plan creation; at most one step that only a trial link reaches. */
export function historicalSequenceValid(p: Parameters<typeof simulatedSequenceValid>[0] & { created_at: string }, blocks: Block[], catalog: Edge[], events: ConnectionEvent[]) {
  const base = catalog.filter(e => !e.trial), all = [...base, ...trialLinksAt(events, base, p.created_at)];
  if (!simulatedSequenceValid(p, blocks, all)) return false;
  const seq = [...p.plan_blocks].filter(b => b.decision !== "removed").sort((a, b) => a.position - b.position).map(b => b.replaced_by_block_id ?? b.block_id);
  return seq.slice(1).filter((id, i) => !reachable(base, seq.slice(0, i + 1), id)).length <= 1;
}
/** Simulated pulses match their answers. Returns counts only; individual answers never leave the server. */
export function pulseAnswerAudit(
  f: { followup_date: string; n_pulse: number | null; pulse_score: number | null; comparable: boolean },
  answers: { employee_id: string; score: number; answered_at: string }[],
  members: { employee_id: string; hire_date: string | null; termination_date: string | null }[],
) {
  const day = Date.parse(f.followup_date), end = day + 7 * 86400000;
  const active = new Set(members.filter(m => (!m.hire_date || Date.parse(m.hire_date) <= day) && (!m.termination_date || Date.parse(m.termination_date) >= day)).map(m => m.employee_id));
  const outsideTeam = answers.filter(a => !active.has(a.employee_id)).length;
  const outsideWindow = answers.filter(a => { const t = Date.parse(a.answered_at); return !(t >= day && t < end); }).length;
  const countOk = answers.length === Number(f.n_pulse ?? 0);
  const mean = answers.length ? answers.reduce((s, a) => s + a.score, 0) / answers.length : null;
  const meanOk = !f.comparable || (mean !== null && f.pulse_score !== null && Math.abs(mean - Number(f.pulse_score)) <= 0.005 + 1e-9);
  return { answers: answers.length, expected: Number(f.n_pulse ?? 0), outsideTeam, outsideWindow, countOk, meanOk, pass: countOk && meanOk && !outsideTeam && !outsideWindow };
}
