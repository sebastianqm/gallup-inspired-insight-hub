// Deterministic financial impact rules. No database or network access.
// Financial figures must never feed block ranking, selection, maturity or trials.

export const COST_FORMATS = ["one_on_one", "team_meeting", "individual_task", "manager_task"] as const;
export type CostFormat = typeof COST_FORMATS[number];
export const COST_FORMAT_LABELS: Record<CostFormat, string> = { one_on_one: "1:1 with each member", team_meeting: "Team meeting", individual_task: "Individual task", manager_task: "Manager task" };
export interface TimeCostInput { format: CostFormat; sessions: number; durationMinutes: number; members: number; hourlyRate: number; laborMultiplier: number; materials: number }
export function blockTimeCost(v: TimeCostInput) {
  const people = v.format === "one_on_one" ? 2 * v.members : v.format === "team_meeting" ? v.members + 1 : v.format === "individual_task" ? v.members : 1;
  const hours = v.sessions * v.durationMinutes / 60 * people;
  const cost = hours * v.hourlyRate * v.laborMultiplier + v.materials;
  const description = v.format === "one_on_one" ? `1:1 with each of ${v.members} members` : COST_FORMAT_LABELS[v.format];
  const formula = `${v.sessions} session${v.sessions === 1 ? "" : "s"} x ${v.durationMinutes} min / 60 x ${people} people (${description}) x $${v.hourlyRate.toFixed(2)}/h x ${v.laborMultiplier} labor multiplier + $${v.materials.toFixed(2)} materials = $${cost.toFixed(2)}`;
  return { people, hours, cost, formula };
}
export interface CostBreakdownLine {
  plan_id?: string; block_id: string | null; label?: string; format?: CostFormat;
  sessions?: number; duration_minutes?: number | null; members?: number; people?: number;
  hours?: number; hourly_rate?: number; labor_multiplier?: number; materials?: number;
  cost: number | null; formula?: string;
}
export function managerTimeInvested(lines: CostBreakdownLine[]) {
  return lines.map((l) => ({ blockId: l.block_id, label: l.label ?? l.block_id ?? "Program overhead", hours: l.hours ?? null, cost: l.cost }));
}
export function totalTimeCost(lines: CostBreakdownLine[], planCount: number, overhead: number): number | null {
  if (lines.some(l => l.cost == null)) return null;
  return lines.reduce((sum, l) => sum + (l.cost ?? 0), 0) + (planCount > 0 ? overhead : 0);
}

/** Non-manager employees who are still active on the follow-up wave date. */
export function activeMemberCount(rows: { is_manager: boolean; termination_date: string | null }[], followDate: string): number {
  return rows.filter((row) => !row.is_manager && (row.termination_date == null || row.termination_date > followDate)).length;
}

export function financialWindowMonths(baseDate: string, followDate: string): number {
  const days = (Date.parse(`${followDate}T00:00:00Z`) - Date.parse(`${baseDate}T00:00:00Z`)) / 86_400_000;
  return Math.max(1, days / 30.44);
}

export interface AnnualImplementationCost {
  windowMonths: number;
  planTimeCostWindow: number | null;
  planTimeCostAnnual: number | null;
  aiCostAnnual: number;
  implementationCost: number | null;
  aiLine: CostBreakdownLine;
}

/** Puts window-based plan time and annual benefits on the same 12-month basis. */
export function annualImplementationCost(lines: CostBreakdownLine[], planCount: number, overhead: number, windowMonths: number, aiMonthly: number): AnnualImplementationCost {
  const planTimeCostWindow = totalTimeCost(lines, planCount, overhead);
  const planTimeCostAnnual = planTimeCostWindow == null ? null : planTimeCostWindow * (12 / windowMonths);
  const aiCostAnnual = aiMonthly * 12;
  return {
    windowMonths,
    planTimeCostWindow,
    planTimeCostAnnual,
    aiCostAnnual,
    implementationCost: planTimeCostAnnual == null ? null : planTimeCostAnnual + aiCostAnnual,
    aiLine: {
      block_id: null,
      label: "AI budget",
      cost: aiCostAnnual,
      formula: `$${aiMonthly.toFixed(2)} per team per month x 12 months = $${aiCostAnnual.toFixed(2)} per year`,
    },
  };
}

export const FINANCIAL_COPY = {
  replacementNote: "Gallup: replacing a frontline employee costs about 40% of annual pay.",
  aiBudgetNote: "AI budget per team. Heavy daily use costs about $2.70 a month at GPT-5 mini list prices.",
  turnoverHighNote: "Gallup meta-analysis: 21% less turnover in high-turnover organizations (above 40% annual turnover).",
  turnoverLowNote: "Gallup meta-analysis: 51% less turnover in low-turnover organizations.",
  potentialLabel: "Potential per year if the team reaches top-quartile engagement",
} as const;

export function turnoverExplanation(a: { turnover_gap_high: number; turnover_gap_low: number; turnover_split: number }): string {
  return `Gallup links top-quartile engagement to ${Math.round(a.turnover_gap_low * 100)}% less turnover in low-turnover organizations and ${Math.round(a.turnover_gap_high * 100)}% less in high-turnover organizations (above ${Math.round(a.turnover_split * 100)}% annual turnover).`;
}

export interface Assumptions {
  adCoef: number;
  neCoef: number;
  engagedCutoff: number;
  adCutoff: number;
  turnoverGapHigh: number;
  turnoverGapLow: number;
  turnoverSplit: number;
  absenceGap: number;
  productivityGap: number;
  replacementMultiplier: number;
  aiCostPerTeamMonth: number;
  workingDays: number;
  percentileGap: number;
  gmBottom: number;
  gmTop: number;
  includeTurnoverAbsence: boolean;
}

export const DEFAULT_ASSUMPTIONS: Assumptions = {
  adCoef: 0.34,
  neCoef: 0,
  engagedCutoff: 4.25,
  adCutoff: 2.75,
  turnoverGapHigh: 0.21,
  turnoverGapLow: 0.51,
  turnoverSplit: 0.4,
  absenceGap: 0.78,
  productivityGap: 0.14,
  replacementMultiplier: 0.4,
  aiCostPerTeamMonth: 20,
  workingDays: 260,
  percentileGap: 75,
  gmBottom: 3.5,
  gmTop: 4.3,
  includeTurnoverAbsence: true,
};

export interface Mix {
  grandMean: number;
  pctEngaged: number;
  pctNotEngaged: number;
  pctActivelyDisengaged: number;
}

export interface TeamImpactInput {
  headcount: number;
  avgSalary: number;
  annualTurnover: number;
  absenceDays: number;
  revenuePerEmployee: number | null;
  base: Mix | null;
  follow: Mix | null;
  suppressed: boolean;
  percentileBase?: number | null;
  percentileFollow?: number | null;
  a: Assumptions;
}

export interface TeamImpact {
  suppressed: boolean;
  costBaseline?: number;
  costFollowup?: number;
  lensA?: number;
  impactFraction?: number;
  turnoverGap?: number;
  exitsAvoided?: number;
  turnoverSavings?: number;
  daysSaved?: number;
  absenceSavings?: number;
  potentialTurnoverSavings?: number;
  potentialAbsenceSavings?: number;
  total?: number;
  productivityReference?: number | null;
  grandMeanChange?: number;
  adPctChange?: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function computeTeamImpact(input: TeamImpactInput): TeamImpact {
  const { headcount, avgSalary, annualTurnover, absenceDays, revenuePerEmployee, base, follow, a } = input;
  if (input.suppressed || !base || !follow) return { suppressed: true };

  const costBaseline = headcount * avgSalary * (base.pctActivelyDisengaged * a.adCoef + base.pctNotEngaged * a.neCoef);
  const costFollowup = headcount * avgSalary * (follow.pctActivelyDisengaged * a.adCoef + follow.pctNotEngaged * a.neCoef);
  const lensA = costBaseline - costFollowup;

  const impactFraction =
    input.percentileBase != null && input.percentileFollow != null
      ? clamp((input.percentileFollow - input.percentileBase) / a.percentileGap, -1, 1)
      : clamp((follow.grandMean - base.grandMean) / (a.gmTop - a.gmBottom), -1, 1);

  const turnoverGap = annualTurnover > a.turnoverSplit ? a.turnoverGapHigh : a.turnoverGapLow;
  const exitsAvoided = headcount * annualTurnover * turnoverGap * impactFraction;
  const turnoverSavings = exitsAvoided * avgSalary * a.replacementMultiplier;
  const daysSaved = headcount * absenceDays * a.absenceGap * impactFraction;
  const absenceSavings = (daysSaved * avgSalary) / a.workingDays;
  const potentialTurnoverSavings = headcount * annualTurnover * turnoverGap * avgSalary * a.replacementMultiplier;
  const potentialAbsenceSavings = (headcount * absenceDays * a.absenceGap * avgSalary) / a.workingDays;

  const total = lensA + (a.includeTurnoverAbsence ? turnoverSavings + absenceSavings : 0);
  const productivityReference =
    revenuePerEmployee != null ? headcount * revenuePerEmployee * a.productivityGap * impactFraction : null;

  return {
    suppressed: false,
    costBaseline,
    costFollowup,
    lensA,
    impactFraction,
    turnoverGap,
    exitsAvoided,
    turnoverSavings,
    daysSaved,
    absenceSavings,
    potentialTurnoverSavings,
    potentialAbsenceSavings,
    total,
    productivityReference,
    grandMeanChange: follow.grandMean - base.grandMean,
    adPctChange: follow.pctActivelyDisengaged - base.pctActivelyDisengaged,
  };
}

export interface AttributionPlan {
  planId: string;
  focusItem: string;
  blockIds: string[];
}

export interface BlockAttribution {
  blockId: string;
  planIds: string[];
  share: number;
  impact: number;
}

export interface AttributionResult {
  blocks: BlockAttribution[];
  unattributed: number;
  totalGain: number;
}

export function attributeImpact(
  teamTotal: number,
  items: Record<string, { base: number; follow: number }>,
  plans: AttributionPlan[],
): AttributionResult {
  const gains: Record<string, number> = {};
  let totalGain = 0;
  for (const [itemId, v] of Object.entries(items)) {
    const g = Math.max(0, v.follow - v.base);
    gains[itemId] = g;
    totalGain += g;
  }

  // credit per block across plans
  const credit = new Map<string, { credit: number; planIds: Set<string> }>();
  const plansByItem = new Map<string, AttributionPlan[]>();
  for (const p of plans) {
    const list = plansByItem.get(p.focusItem) ?? [];
    list.push(p);
    plansByItem.set(p.focusItem, list);
  }
  for (const [itemId, gain] of Object.entries(gains)) {
    if (gain <= 0) continue;
    const itemPlans = plansByItem.get(itemId) ?? [];
    if (itemPlans.length === 0) continue;
    const perPlan = gain / itemPlans.length;
    for (const plan of itemPlans) {
      const credited = plan.blockIds.filter((b) => !b.startsWith("FUP_"));
      if (credited.length === 0) continue; // measurement-only plans get no credit
      const perBlock = perPlan / credited.length;
      for (const blockId of credited) {
        const entry = credit.get(blockId) ?? { credit: 0, planIds: new Set<string>() };
        entry.credit += perBlock;
        entry.planIds.add(plan.planId);
        credit.set(blockId, entry);
      }
    }
  }

  const blocks: BlockAttribution[] = [];
  let attributed = 0;
  for (const [blockId, entry] of credit) {
    const share = totalGain > 0 ? entry.credit / totalGain : 0;
    const impact = teamTotal > 0 ? teamTotal * share : 0;
    attributed += impact;
    blocks.push({ blockId, planIds: [...entry.planIds].sort(), share, impact });
  }
  blocks.sort((x, y) => x.blockId.localeCompare(y.blockId));

  return { blocks, unattributed: teamTotal - attributed, totalGain };
}

export function roi(net: number, cost: number | null): number | null {
  if (cost == null || cost === 0) return null;
  return net / cost;
}

export function isIllustrative(comparableCycles: number): boolean {
  return comparableCycles < 10;
}

/**
 * Illustrative flag for a run, consistent with the Follow-up "Block associations" rule:
 * a block is reportable only with 10+ comparable cycles. A run is illustrative when the
 * team has no credited block, or any credited block has fewer than 10 observations.
 */
export function runIsIllustrative(creditedBlockIds: string[], blockObservations: Record<string, number>): boolean {
  if (creditedBlockIds.length === 0) return true;
  return creditedBlockIds.some((id) => isIllustrative(blockObservations[id] ?? 0));
}

/** Safe manager-facing payload: never salary, turnover, absence or raw run inputs. */
export interface ManagerFinancialImpact {
  status: "ok" | "suppressed" | "no_run";
  grandMeanChange: number | null;
  adPctChange: number | null;
  totalImpact: number | null;
  implementationCost: number | null;
  netImpact: number | null;
  roi: number | null;
  potentialImpact: number | null;
  illustrative: boolean;
  measuredItems: string[];
  carriedItems: string[];
  attribution: { blockId: string | null; blockName: string | null; impact: number; share: number | null; unattributed: boolean }[];
  createdAt: string | null;
}

export function toManagerImpact(
  viewRow: Record<string, unknown> | null,
  attribution: ManagerFinancialImpact["attribution"],
): ManagerFinancialImpact {
  if (!viewRow) {
    return { status: "no_run", grandMeanChange: null, adPctChange: null, totalImpact: null, implementationCost: null, netImpact: null, roi: null, potentialImpact: null, illustrative: true, measuredItems: [], carriedItems: [], attribution: [], createdAt: null };
  }
  const num = (k: string) => (viewRow[k] == null ? null : Number(viewRow[k]));
  const list = (k: string) => (Array.isArray(viewRow[k]) ? (viewRow[k] as string[]) : []);
  return {
    status: viewRow["suppressed"] ? "suppressed" : "ok",
    grandMeanChange: num("grand_mean_change"),
    adPctChange: num("ad_pct_change"),
    totalImpact: num("total_impact"),
    implementationCost: num("implementation_cost"),
    netImpact: num("net_impact"),
    roi: num("roi"),
    potentialImpact: num("potential_impact"),
    illustrative: Boolean(viewRow["illustrative"]),
    measuredItems: list("measured_items"),
    carriedItems: list("carried_items"),
    attribution,
    createdAt: (viewRow["created_at"] as string) ?? null,
  };
}

/** Maps the snake_case finance_assumptions row to the camelCase Assumptions type. Every field is mapped explicitly. */
export function mapAssumptions(row: Record<string, unknown>): Assumptions {
  const n = (k: string) => Number(row[k]);
  return {
    adCoef: n("ad_coef"),
    neCoef: n("ne_coef"),
    engagedCutoff: n("engaged_cutoff"),
    adCutoff: n("ad_cutoff"),
    turnoverGapHigh: n("turnover_gap_high"),
    turnoverGapLow: n("turnover_gap_low"),
    turnoverSplit: n("turnover_split"),
    absenceGap: n("absence_gap"),
    productivityGap: n("productivity_gap"),
    replacementMultiplier: n("replacement_multiplier"),
    aiCostPerTeamMonth: n("ai_cost_per_team_month"),
    workingDays: n("working_days"),
    percentileGap: n("percentile_gap"),
    gmBottom: n("gm_bottom"),
    gmTop: n("gm_top"),
    includeTurnoverAbsence: Boolean(row["include_turnover_absence"]),
  };
}

export interface WindowPlanRow {
  plan_id: string;
  status: string;
  created_at: string;
  focus_item: string | null;
  is_simulated?: boolean | null;
}

export interface WindowBlockRow {
  plan_id: string;
  position: number;
  block_id: string;
  decision: string;
  replaced_by_block_id: string | null;
}

/** Plan statuses whose blocks count toward the financial window. */
export const PLAN_WINDOW_STATUSES = ["accepted", "in_progress", "completed"] as const;

/**
 * Plans of a team whose creation date falls inside [baseDate, followDate] (inclusive, ISO dates),
 * with their live blocks in position order (replacements applied, removed blocks dropped).
 */
export function plansInWindow(plans: WindowPlanRow[], blocks: WindowBlockRow[], baseDate: string, followDate: string): AttributionPlan[] {
  const byPlan = new Map<string, WindowBlockRow[]>();
  for (const b of blocks) {
    const list = byPlan.get(b.plan_id) ?? [];
    list.push(b);
    byPlan.set(b.plan_id, list);
  }
  const out: AttributionPlan[] = [];
  for (const p of plans) {
    if (!(PLAN_WINDOW_STATUSES as readonly string[]).includes(p.status)) continue;
    const d = p.created_at.slice(0, 10);
    if (d < baseDate || d > followDate) continue;
    const live = (byPlan.get(p.plan_id) ?? [])
      .filter((b) => b.decision !== "removed")
      .sort((a, b) => a.position - b.position)
      .map((b) => b.replaced_by_block_id ?? b.block_id);
    out.push({ planId: p.plan_id, focusItem: p.focus_item ?? "", blockIds: live });
  }
  return out;
}

/** Cross-field validation for finance_assumptions edits (used by saveFinanceAssumptions). */
export function assumptionsRefinement(v: { engaged_cutoff: number; ad_cutoff: number; gm_top: number; gm_bottom: number }): string | null {
  if (v.engaged_cutoff <= v.ad_cutoff) return "Engaged cutoff must be greater than the Actively Disengaged cutoff.";
  if (v.gm_top <= v.gm_bottom) return "Top quartile mean must be greater than bottom quartile mean.";
  return null;
}

/** Per-plan cost and estimated benefit. A block's impact is split evenly across the plans that credited it; FUP blocks cost time but get no benefit. */
export interface PlanFinancialBlock { blockId: string; cost: number | null; hours: number | null; benefit: number; credited: boolean }
export interface PlanFinancial { planId: string; blocks: PlanFinancialBlock[]; cost: number | null; benefit: number; net: number | null; roi: number | null }
export function planFinancials(lines: CostBreakdownLine[], blocks: { blockId: string; planIds: string[]; impact: number }[], annualFactor = 1): PlanFinancial[] {
  const byPlan = new Map<string, PlanFinancialBlock[]>();
  for (const l of lines) {
    if (!l.plan_id || !l.block_id) continue;
    const a = blocks.find((b) => b.blockId === l.block_id && b.planIds.includes(l.plan_id!));
    const benefit = a ? Number(a.impact) / a.planIds.length : 0;
    const list = byPlan.get(l.plan_id) ?? [];
    list.push({ blockId: l.block_id, cost: l.cost == null ? null : l.cost * annualFactor, hours: l.hours ?? null, benefit, credited: !!a });
    byPlan.set(l.plan_id, list);
  }
  return [...byPlan].map(([planId, bs]) => {
    const cost = bs.some((b) => b.cost == null) ? null : bs.reduce((s, b) => s + (b.cost ?? 0), 0);
    const benefit = bs.reduce((s, b) => s + b.benefit, 0);
    const net = cost == null ? null : benefit - cost;
    return { planId, blocks: bs, cost, benefit, net, roi: net == null ? null : roi(net, cost) };
  });
}
