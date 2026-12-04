import { describe, expect, it } from "vitest";
import {
  attributeImpact,
  computeTeamImpact,
  DEFAULT_ASSUMPTIONS,
  FINANCIAL_COPY,
  isIllustrative,
  roi,
  runIsIllustrative,
  toManagerImpact,
  turnoverExplanation,
  type Mix,
} from "./financial.rules";

const close = (actual: number | undefined, expected: number) => {
  expect(actual).toBeDefined();
  expect(Math.abs((actual as number) - expected)).toBeLessThan(1e-6);
};

describe("runIsIllustrative", () => {
  it("is illustrative when the team has no credited block", () => {
    expect(runIsIllustrative([], {})).toBe(true);
  });
  it("is illustrative when any credited block has fewer than 10 observations", () => {
    expect(runIsIllustrative(["REC_01", "REC_02"], { REC_01: 21, REC_02: 9 })).toBe(true);
  });
  it("is illustrative when a credited block has no observations recorded", () => {
    expect(runIsIllustrative(["REC_01"], {})).toBe(true);
  });
  it("is not illustrative when every credited block has 10 or more observations", () => {
    expect(runIsIllustrative(["REC_01", "FUP_01"], { REC_01: 10, FUP_01: 14 })).toBe(false);
  });
});

describe("toManagerImpact", () => {
  const viewRow = {
    team_id: "T12", baseline_wave: "W0", followup_wave: "W2",
    grand_mean_change: "0.037", ad_pct_change: "-0.05", total_impact: "1545.83",
    implementation_cost: "1800", net_impact: "-254.17", roi: "-0.141", potential_impact: "12000",
    illustrative: false, suppressed: false, created_at: "2026-10-24T00:00:00Z", run_id: "FIR_1",
    n: 10, measured_items: ["Q04"], carried_items: ["Q01"], block_observations: { REC_01: 21 },
  };
  it("returns the safe manager payload for a normal run", () => {
    const out = toManagerImpact(viewRow, [{ blockId: "REC_01", blockName: "Recognition", impact: 772.92, share: 0.5, unattributed: false }]);
    expect(out.status).toBe("ok");
    expect(out.totalImpact).toBeCloseTo(1545.83);
    expect(out.potentialImpact).toBeCloseTo(12000);
    expect(out.measuredItems).toEqual(["Q04"]);
    expect(out.attribution).toHaveLength(1);
  });
  it("never exposes salary, turnover, absence or run inputs", () => {
    const out = toManagerImpact(viewRow, []);
    const json = JSON.stringify(out).toLowerCase();
    for (const forbidden of ["salary", "turnover", "absence", "inputs", "avg_salary"]) {
      expect(json).not.toContain(forbidden);
    }
    expect(Object.keys(out).sort()).toEqual(
      ["status", "grandMeanChange", "adPctChange", "totalImpact", "implementationCost", "netImpact", "roi", "potentialImpact", "illustrative", "measuredItems", "carriedItems", "attribution", "createdAt"].sort(),
    );
  });
  it("marks suppressed runs and missing runs distinctly", () => {
    expect(toManagerImpact({ ...viewRow, suppressed: true }, []).status).toBe("suppressed");
    expect(toManagerImpact(null, []).status).toBe("no_run");
  });
});

const baseMix: Mix = { grandMean: 3.34, pctEngaged: 0.08, pctNotEngaged: 0.76, pctActivelyDisengaged: 0.16 };
const followMix: Mix = { grandMean: 3.44, pctEngaged: 0.12, pctNotEngaged: 0.8, pctActivelyDisengaged: 0.08 };

const baseInput = {
  headcount: 25,
  avgSalary: 62000,
  annualTurnover: 0.22,
  absenceDays: 6,
  revenuePerEmployee: null,
  base: baseMix,
  follow: followMix,
  suppressed: false,
  a: DEFAULT_ASSUMPTIONS,
};

describe("computeTeamImpact", () => {
  it("A: computes the full worked example", () => {
    const r = computeTeamImpact(baseInput);
    expect(r.suppressed).toBe(false);
    close(r.costBaseline, 84320);
    close(r.costFollowup, 42160);
    close(r.lensA, 42160);
    close(r.impactFraction, 0.125);
    close(r.turnoverGap, 0.51);
    close(r.exitsAvoided, 0.350625);
    close(r.turnoverSavings, 8695.5);
    close(r.daysSaved, 14.625);
    close(r.absenceSavings, 3487.5);
    close(r.potentialTurnoverSavings, 69564);
    close(r.potentialAbsenceSavings, 27900);
    close(r.total, 54343);
    expect(r.productivityReference).toBeNull();
  });

  it("B: excludes turnover and absence when the assumption is off", () => {
    const r = computeTeamImpact({ ...baseInput, a: { ...DEFAULT_ASSUMPTIONS, includeTurnoverAbsence: false } });
    close(r.total, 42160);
  });

  it("C: suppressed input returns only the suppression flag", () => {
    const r = computeTeamImpact({ ...baseInput, suppressed: true });
    expect(r).toEqual({ suppressed: true });
    expect(computeTeamImpact({ ...baseInput, base: null })).toEqual({ suppressed: true });
  });

  it("D: clamps the impact fraction to [-1, 1]", () => {
    const up = computeTeamImpact({ ...baseInput, follow: { ...followMix, grandMean: baseMix.grandMean + 2 } });
    const down = computeTeamImpact({ ...baseInput, follow: { ...followMix, grandMean: baseMix.grandMean - 2 } });
    close(up.impactFraction, 1);
    close(down.impactFraction, -1);
  });

  it("E: high-turnover teams use the 0.21 gap", () => {
    const r = computeTeamImpact({ ...baseInput, annualTurnover: 0.48 });
    close(r.turnoverGap, 0.21);
  });

  it("F: percentiles override grand-mean change", () => {
    const r = computeTeamImpact({ ...baseInput, percentileBase: 40, percentileFollow: 70 });
    close(r.impactFraction, 0.4);
  });

  it("uses 40% replacement cost and computes T02 top-quartile turnover potential", () => {
    expect(DEFAULT_ASSUMPTIONS.replacementMultiplier).toBe(0.4);
    const r = computeTeamImpact({ ...baseInput, headcount: 11, avgSalary: 38000, annualTurnover: 0.42 });
    close(r.potentialTurnoverSavings, 14747.04);
  });
});

describe("financial UI copy", () => {
  it("states the high and low turnover benchmarks in the correct order", () => {
    expect(FINANCIAL_COPY.turnoverHighNote).toBe("Gallup meta-analysis: 21% less turnover in high-turnover organizations (above 40% annual turnover).");
    expect(FINANCIAL_COPY.turnoverLowNote).toBe("Gallup meta-analysis: 51% less turnover in low-turnover organizations.");
    expect(turnoverExplanation({ turnover_gap_high: 0.21, turnover_gap_low: 0.51, turnover_split: 0.4 })).toBe("Gallup links top-quartile engagement to 51% less turnover in low-turnover organizations and 21% less in high-turnover organizations (above 40% annual turnover).");
  });

  it("uses the approved replacement, AI and potential wording", () => {
    expect(FINANCIAL_COPY.replacementNote).toBe("Gallup: replacing a frontline employee costs about 40% of annual pay.");
    expect(FINANCIAL_COPY.aiBudgetNote).toBe("AI budget per team. Heavy daily use costs about $2.70 a month at GPT-5 mini list prices.");
    expect(FINANCIAL_COPY.potentialLabel).toBe("Potential per year if the team reaches top-quartile engagement");
  });
});

describe("attributeImpact", () => {
  it("G: measurement blocks get no credit and the rest is unattributed", () => {
    const items = { Q04: { base: 3, follow: 3.4 }, Q01: { base: 3, follow: 3.2 }, Q07: { base: 3, follow: 2.9 } };
    const r = attributeImpact(1000, items, [{ planId: "P1", focusItem: "Q04", blockIds: ["REC_02", "FUP_01"] }]);
    const rec = r.blocks.find((b) => b.blockId === "REC_02");
    close(rec?.impact, 666.6666666667);
    expect(r.blocks.some((b) => b.blockId === "FUP_01")).toBe(false);
    close(r.unattributed, 333.3333333333);
    close(r.totalGain, 0.6);
  });

  it("H: an item's gain splits evenly across plans, then across credited blocks", () => {
    const items = { Q04: { base: 3, follow: 3.3 } };
    const r = attributeImpact(900, items, [
      { planId: "P1", focusItem: "Q04", blockIds: ["REC_01", "REC_02", "FUP_01"] },
      { planId: "P2", focusItem: "Q04", blockIds: ["REC_02", "FUP_01"] },
    ]);
    close(r.blocks.find((b) => b.blockId === "REC_01")?.impact, 225);
    close(r.blocks.find((b) => b.blockId === "REC_02")?.impact, 675);
    close(r.unattributed, 0);
  });

  it("I: negative team totals attribute nothing to blocks", () => {
    const items = { Q04: { base: 3, follow: 3.4 } };
    const r = attributeImpact(-500, items, [{ planId: "P1", focusItem: "Q04", blockIds: ["REC_02"] }]);
    expect(r.blocks.every((b) => b.impact === 0)).toBe(true);
    close(r.unattributed, -500);
  });

  it("zero total gain leaves everything unattributed", () => {
    const r = attributeImpact(100, { Q04: { base: 3, follow: 2.9 } }, [{ planId: "P1", focusItem: "Q04", blockIds: ["REC_02"] }]);
    expect(r.totalGain).toBe(0);
    expect(r.blocks.every((b) => b.share === 0 && b.impact === 0)).toBe(true);
    close(r.unattributed, 100);
  });
});

describe("roi and illustrative flags", () => {
  it("J: roi is null without a positive cost", () => {
    expect(roi(100, null)).toBeNull();
    expect(roi(100, 0)).toBeNull();
    close(roi(100, 50) as number, 2);
  });

  it("K: fewer than 10 comparable cycles is illustrative", () => {
    expect(isIllustrative(9)).toBe(true);
    expect(isIllustrative(10)).toBe(false);
  });
});
