import { MIN_EVIDENCE_RESULTS } from "./evidence.rules";
export const DEFAULT_ACTIVE_BLOCK_LIMIT = 20;
export function canManageLimit(role: string) { return role === "hr" || role === "developer"; }
export function planStage(plan: { status: string; is_draft?: boolean }) {
  return plan.status === "proposed" ? plan.is_draft ? "draft" : "new" : plan.status;
}
export function canEditPlan(plan: { status: string }) { return plan.status === "proposed"; }
export function canDeletePlan(plan: { status: string; is_draft?: boolean }) {
  return ["draft", "accepted", "in_progress"].includes(planStage(plan));
}
export function canRejectRecommendation(plan: { status: string; is_draft?: boolean; is_simulated?: boolean }) {
  return planStage(plan) === "new" && !plan.is_simulated;
}
export function hasRunningArea(plans: { status: string; focus_item: string | null }[], area: string) {
  return plans.some(p => p.status === "in_progress" && p.focus_item === area);
}
export function proposalDecision(reviewed: boolean, matches: string[], active: number, limit = DEFAULT_ACTIVE_BLOCK_LIMIT) {
  return reviewed && matches.length === 0 && active < limit ? "auto_approved" : "pending";
}
/** Illustration only from "Early signal" or better under the shared evidence rule (3+ results). */
export function teamScenario(baseline: number | null, delta: number | null, cycles: number) {
  if (baseline === null || delta === null || cycles < MIN_EVIDENCE_RESULTS) return null;
  return [{ week: "Now", score: baseline }, { week: "6 weeks", score: Math.min(5, Math.max(1, baseline + delta / 2)) }, { week: "12 weeks", score: Math.min(5, Math.max(1, baseline + delta)) }];
}
export const START_AFTER_HOURS = 24;
export const DEFAULT_MEASUREMENT_WINDOW_WEEKS = 6;
/**
 * Fixed Follow-up step date for a plan: the last block's due date plus the measurement window
 * (default 6 weeks, or the longest measurement_window_weeks set by a block in the plan).
 * Follow-up is a system stage, never a block.
 */
export function followUpDate(
  steps: { due_date?: string | null }[],
  planBlocks: { eligibility_rules?: { measurement_window_weeks?: number } | null }[],
  from = new Date(),
) {
  const dues = steps.map((s) => s.due_date).filter((d): d is string => !!d).sort();
  const base = dues.length ? new Date(`${dues[dues.length - 1]}T00:00:00Z`) : from;
  const weeks = Math.max(DEFAULT_MEASUREMENT_WINDOW_WEEKS, ...planBlocks.map((b) => Number(b.eligibility_rules?.measurement_window_weeks) || 0));
  const d = new Date(base);
  d.setDate(d.getDate() + weeks * 7);
  return d.toISOString().slice(0, 10);
}
export const FOLLOW_UP_QUESTIONS = ["Did we do what we said?", "Did it make a difference?"] as const;
/** Planned units of work per block (what "done" means). A block without an entry uses 1 unit. */
export const BLOCK_UNITS: Record<string, number> = {
  CLR_03: 4, // week 1 to week 4 check-in
  CLR_04: 1, // goal written
  RES_03: 2, // barrier list made, one item fixed
  RES_05: 1, // item dropped or delayed
  STR_01: 4, // week 1 to week 4 strength-matched task
  REC_02: 4, // week 1 to week 4 recognition
  REC_03: 3, // huddle 1 to 3
  CARE_01: 2, // check-in held, support action done
  DEV_01: 2, // goal and next step agreed, week 4 check held
  VOI_02: 2, // round 1 and round 2 idea owned
  VOI_03: 2, // update 1 and update 2 posted
  PUR_02: 2, // contact 1 and contact 2 held
  PUR_03: 1, // map posted
  QLT_03: 1, // criteria posted
  QLT_05: 3, // target set, week 2 review, week 4 review
  REL_03: 2, // round 1 and round 2 matched
  PRG_01: 3, // review 1 to 3
  PRG_02: 2, // conversation held, step agreed
  GRO_02: 1, // assignment accepted
  GRO_03: 2, // plan written, plan approved
};
export function unitsPlanned(blockId: string) {
  return BLOCK_UNITS[blockId] ?? 1;
}
/** Units done for a recorded result: completed = all units, partly done = 1 to planned-1, not done = 0. */
export function unitsDoneFor(result: "completed" | "partial" | "not_done", planned: number, explicit?: number | null) {
  if (typeof explicit === "number") return Math.max(0, Math.min(planned, explicit));
  if (result === "completed") return planned;
  if (result === "not_done") return 0;
  return Math.max(1, planned - 1);
}
export const PULSE_WINDOW_DAYS = 7;
/** The team pulse opens on the Follow-up date and stays open for 7 days. */
export function pulseWindow(followUp: string) {
  const open = new Date(`${followUp}T00:00:00Z`);
  const close = new Date(open);
  close.setDate(close.getDate() + PULSE_WINDOW_DAYS);
  return { opens: followUp, closes: close.toISOString().slice(0, 10) };
}
export function isPulseOpen(followUp: string, today: string) {
  return today >= followUp && today <= pulseWindow(followUp).closes;
}
export function isPulseClosed(followUp: string, today: string) {
  return today > pulseWindow(followUp).closes;
}
/** An accepted plan starts for the whole team after 24h, or earlier as soon as any team member views it. */
export function shouldStartPlan(plan: { status: string; accepted_at: string | null }, now: Date, memberViewed: boolean) {
  if (plan.status !== "accepted") return false;
  if (memberViewed) return true;
  if (!plan.accepted_at) return false;
  return now.getTime() - new Date(plan.accepted_at).getTime() >= START_AFTER_HOURS * 3600_000;
}
/** Per-member progress over the plan's live blocks (0..1). */
export function memberProgress(completedBlocks: string[], liveBlocks: string[]) {
  if (!liveBlocks.length) return 0;
  return liveBlocks.filter(b => completedBlocks.includes(b)).length / liveBlocks.length;
}

export type CloseCheck = { id: "status" | "blocks" | "pulse" | "members"; ok: boolean; blocking: boolean; label: string };
/**
 * Conditions to formally close a plan with the Follow-up answers. Blocking: plan in progress,
 * every live block has a result, and the team pulse is closed. Pending members only warn.
 */
export function closeReadiness(p: { status: string; blockResults: (string | null)[]; pulseClosed: boolean; membersPending: number }) {
  const recorded = p.blockResults.filter(Boolean).length;
  const checks: CloseCheck[] = [
    { id: "status", ok: p.status === "in_progress", blocking: true, label: p.status === "in_progress" ? "Plan is in progress" : "Plan must be in progress" },
    { id: "blocks", ok: recorded === p.blockResults.length, blocking: true, label: `Results recorded for ${recorded}/${p.blockResults.length} blocks` },
    { id: "pulse", ok: p.pulseClosed, blocking: true, label: p.pulseClosed ? "Team pulse closed" : "Team pulse must be sent and closed" },
    { id: "members", ok: p.membersPending === 0, blocking: false, label: p.membersPending === 0 ? "Every member finished their activities" : `${p.membersPending} member(s) still have pending activities` },
  ];
  return { checks, canClose: checks.every(c => c.ok || !c.blocking) };
}
/** Pulse can be sent early once every live block has a recorded result; it opens today. */
export function canSendPulseNow(p: { status: string; blockResults: (string | null)[]; hasFollowup: boolean }) {
  return p.status === "in_progress" && !p.hasFollowup && p.blockResults.length > 0 && p.blockResults.every(Boolean);
}
