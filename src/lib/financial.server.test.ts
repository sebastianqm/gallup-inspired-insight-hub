import { describe, expect, it } from "vitest";
import { activeMemberCount, assumptionsRefinement, DEFAULT_ASSUMPTIONS, mapAssumptions, plansInWindow, type WindowBlockRow, type WindowPlanRow } from "./financial.rules";

const snakeRow = {
  ad_coef: 0.34, ne_coef: 0, engaged_cutoff: 4.25, ad_cutoff: 2.75,
  turnover_gap_high: 0.21, turnover_gap_low: 0.51, turnover_split: 0.4,
  absence_gap: 0.78, productivity_gap: 0.14, replacement_multiplier: 0.4,
  ai_cost_per_team_month: 20, working_days: 260, percentile_gap: 75, gm_bottom: 3.5, gm_top: 4.3,
  include_turnover_absence: true,
};

describe("assumptionsRefinement", () => {
  const base = { engaged_cutoff: 4.25, ad_cutoff: 2.75, gm_top: 4.3, gm_bottom: 3.5 };
  it("accepts valid cutoffs", () => expect(assumptionsRefinement(base)).toBeNull());
  it("rejects engaged cutoff below the Actively Disengaged cutoff", () =>
    expect(assumptionsRefinement({ ...base, engaged_cutoff: 2.5 })).toBe("Engaged cutoff must be greater than the Actively Disengaged cutoff."));
  it("rejects equal cutoffs", () =>
    expect(assumptionsRefinement({ ...base, engaged_cutoff: 2.75 })).toBe("Engaged cutoff must be greater than the Actively Disengaged cutoff."));
  it("keeps the top-quartile rule", () =>
    expect(assumptionsRefinement({ ...base, gm_top: 3.5 })).toBe("Top quartile mean must be greater than bottom quartile mean."));
});

describe("mapAssumptions", () => {
  it("maps every snake_case field to its camelCase Assumptions key", () => {
    const mapped = mapAssumptions(snakeRow);
    expect(mapped).toEqual(DEFAULT_ASSUMPTIONS);
    expect(Object.keys(mapped).sort()).toEqual(Object.keys(DEFAULT_ASSUMPTIONS).sort());
    expect(Object.keys(snakeRow)).toHaveLength(Object.keys(DEFAULT_ASSUMPTIONS).length);
  });
});

const plan = (over: Partial<WindowPlanRow>): WindowPlanRow => ({
  plan_id: "P1", status: "in_progress", created_at: "2026-03-01T10:00:00Z", focus_item: "Q01", ...over,
});
const block = (over: Partial<WindowBlockRow>): WindowBlockRow => ({
  plan_id: "P1", position: 1, block_id: "REC_01", decision: "accepted", replaced_by_block_id: null, ...over,
});

describe("activeMemberCount", () => {
  it("excludes managers and people who left on or before the follow-up wave", () => {
    expect(activeMemberCount([
      { is_manager: false, termination_date: null },
      { is_manager: false, termination_date: "2026-05-12" },
      { is_manager: false, termination_date: "2026-05-11" },
      { is_manager: false, termination_date: "2025-11-07" },
      { is_manager: true, termination_date: null },
    ], "2026-05-11")).toBe(2);
  });
});

describe("plansInWindow", () => {
  const base = "2026-02-02";
  const follow = "2026-05-11";

  it("includes a plan created inside the window", () => {
    const out = plansInWindow([plan({})], [block({})], base, follow);
    expect(out).toEqual([{ planId: "P1", focusItem: "Q01", blockIds: ["REC_01"] }]);
  });

  it("excludes a plan created after the follow-up wave", () => {
    expect(plansInWindow([plan({ created_at: "2026-05-12" })], [block({})], base, follow)).toEqual([]);
  });

  it("excludes a removed plan", () => {
    expect(plansInWindow([plan({ status: "removed" })], [block({})], base, follow)).toEqual([]);
  });

  it("excludes a proposed plan", () => {
    expect(plansInWindow([plan({ status: "proposed" })], [block({})], base, follow)).toEqual([]);
  });

  it("uses the replacement block when a block was replaced", () => {
    const out = plansInWindow([plan({})], [block({ replaced_by_block_id: "REC_02" })], base, follow);
    expect(out[0]?.blockIds).toEqual(["REC_02"]);
  });

  it("excludes removed blocks and keeps position order", () => {
    const out = plansInWindow(
      [plan({})],
      [block({ position: 2, block_id: "REC_02" }), block({ position: 1, block_id: "REC_01" }), block({ position: 3, block_id: "REC_03", decision: "removed" })],
      base, follow,
    );
    expect(out[0]?.blockIds).toEqual(["REC_01", "REC_02"]);
  });
});
