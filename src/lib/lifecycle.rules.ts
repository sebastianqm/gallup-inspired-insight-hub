export const DEFAULT_ACTIVE_BLOCK_LIMIT = 20;
export function canManageLimit(role: string) { return role === "hr" || role === "developer"; }
export function planStage(plan: { status: string; is_draft?: boolean }) {
  return plan.status === "proposed" ? plan.is_draft ? "draft" : "new" : plan.status;
}
export function canEditPlan(plan: { status: string }) { return plan.status === "proposed"; }
export function canDeletePlan(plan: { status: string; is_draft?: boolean }) {
  return ["draft", "accepted", "in_progress"].includes(planStage(plan));
}
export function hasRunningArea(plans: { status: string; focus_item: string | null }[], area: string) {
  return plans.some(p => p.status === "in_progress" && p.focus_item === area);
}
export function proposalDecision(reviewed: boolean, matches: string[], active: number, limit = DEFAULT_ACTIVE_BLOCK_LIMIT) {
  return reviewed && matches.length === 0 && active < limit ? "auto_approved" : "pending";
}
export function teamScenario(baseline: number | null, delta: number | null, cycles: number) {
  if (baseline === null || delta === null || cycles < 10) return null;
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
