// Deterministic financial impact rules. No database or network access.
// Financial figures must never feed block ranking, selection, maturity or trials.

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
  replacementMultiplier: 0.5,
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
