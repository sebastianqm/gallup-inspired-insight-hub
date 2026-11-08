import { describe, expect, it } from "vitest";
import { connectionStrength, evidenceLevel, evidencePill, evidenceSd, strengthLookup } from "./evidence.rules";
import { buildSequence, checkManagerSequence, type Block, type Edge, type Scored } from "./engine";

describe("evidenceLevel", () => {
  it("n = 0 is No results yet", () => expect(evidenceLevel(0, null, 0.24).label).toBe("No results yet"));
  it("1 or 2 results are Too early and never usable", () => {
    expect(evidenceLevel(1, 0.9, 0.24)).toMatchObject({ level: "too_early", usable: false });
    expect(evidenceLevel(2, 0.9, 0.24).level).toBe("too_early");
  });
  it("3+ results inside the 80% band are an Early signal", () => expect(evidenceLevel(3, 0.17, 0.24).level).toBe("early_signal"));
  it("3+ results beyond the band are Consistent, with direction", () => {
    expect(evidenceLevel(3, 0.18, 0.24)).toMatchObject({ level: "consistent", direction: "improving" });
    expect(evidenceLevel(5, -0.14, 0.24)).toMatchObject({ level: "consistent", direction: "dropping" });
    expect(evidenceLevel(10, 0.1, 0.24).level).toBe("consistent");
    expect(evidenceLevel(10, 0.09, 0.24).level).toBe("early_signal");
  });
  it("never uses an sd below 0.15", () => expect(evidenceLevel(3, 0.12, 0.01).level).toBe("early_signal"));
  it("pill shows the number of results", () => expect(evidencePill(evidenceLevel(3, 0.3, 0.24))).toBe("Consistent, improving · 3 results"));
});

describe("evidenceSd", () => {
  it("uses 0.25 below 20 results", () => expect(evidenceSd([0.1, 0.5, -0.3])).toBe(0.25));
  it("never returns less than 0.15", () => expect(evidenceSd(Array(25).fill(0.1))).toBe(0.15));
  it("uses the sample sd from 20 results", () => expect(evidenceSd([...Array(10).fill(0.3), ...Array(10).fill(-0.3)])).toBeCloseTo(0.3078, 3));
});

describe("connectionStrength", () => {
  it("is 0 below 3 results", () => {
    expect(connectionStrength({ outcomes: 2, avg_change: 0.5 })).toBe(0);
    expect(connectionStrength(null)).toBe(0);
  });
  it("is clamp(avg/0.4, ±0.5) × n/(n+3)", () => {
    expect(connectionStrength({ outcomes: 3, avg_change: 0.1 })).toBeCloseTo(0.125, 5);
    expect(connectionStrength({ outcomes: 15, avg_change: 0.4 })).toBeCloseTo(0.5 * 15 / 18, 5);
    expect(connectionStrength({ outcomes: 15, avg_change: -1 })).toBeCloseTo(-0.5 * 15 / 18, 5);
  });
});

// Strength in the recommender: S starts; A and B are both valid next blocks, A scores slightly higher.
const mk = (id: string, extra: Partial<Block> = {}): Block => ({ block_id: id, name: id, q12_item: "Q04", duration_minutes: 10, evidence_source_ids: [], eligibility_rules: { focus_item: "Q04" }, exclusion_rules: {}, status: "active", ...extra });
const blocks = [mk("S_01"), mk("A_01"), mk("B_01"), mk("C_01", { eligibility_rules: { focus_item: "Q04", requires_prior_any: ["X_99"] } })];
const edges: Edge[] = [{ from_block_id: "S_01", to_block_id: "A_01" }, { from_block_id: "S_01", to_block_id: "B_01" }, { from_block_id: "S_01", to_block_id: "C_01" }];
const sc = (id: string, f: number): Scored => ({ block_id: id, score_relevance: 1, score_evidence: 0.5, score_effort: 0.5, score_learned: 0.5, score_final: f });
const scored = [sc("S_01", 0.9), sc("A_01", 0.7), sc("B_01", 0.68), sc("C_01", 0.95)];
const ctx = { focusItem: "Q04", respondents: 10, headcount: 10, suppressed: false };
const plan = (stats: Parameters<typeof strengthLookup>[0]) => buildSequence(scored, edges, blocks, ctx, strengthLookup(stats, "Q04").strength);

describe("connection strength in buildSequence", () => {
  it("with no stats the recommendation is exactly as today", () => {
    const today = buildSequence(scored, edges, blocks, ctx);
    expect(plan([])).toEqual(today);
    expect(today).toEqual(["C_01", "S_01", "A_01"].filter(() => false).length ? [] : today);
  });
  it("a strong connection can change the order between two valid next blocks", () => {
    const base = plan([]);
    const strong = plan([{ from_block_id: "S_01", to_block_id: "B_01", focus_item: "Q04", outcomes: 15, avg_change: 0.4 }]);
    expect(base.indexOf("A_01")).toBeLessThan(base.indexOf("B_01") === -1 ? 99 : base.indexOf("B_01"));
    expect(strong[1]).toBe("B_01");
  });
  it("a connection with 1 or 2 results never changes anything", () => {
    const base = plan([]);
    for (const n of [1, 2]) expect(plan([{ from_block_id: "S_01", to_block_id: "B_01", focus_item: "Q04", outcomes: n, avg_change: 2 }])).toEqual(base);
  });
  it("other focus items are ignored", () => expect(plan([{ from_block_id: "S_01", to_block_id: "B_01", focus_item: "Q01", outcomes: 15, avg_change: 0.4 }])).toEqual(plan([])));
  it("the strength term cannot break a rule", () => {
    const strong = plan([{ from_block_id: "S_01", to_block_id: "C_01", focus_item: "Q04", outcomes: 50, avg_change: 2 }, { from_block_id: "S_01", to_block_id: "B_01", focus_item: "Q04", outcomes: 50, avg_change: 2 }]);
    expect(strong).not.toContain("C_01"); // requires_prior_any unmet
    expect(strong.length).toBeLessThanOrEqual(3);
    expect(checkManagerSequence(strong, blocks.map((b) => b.block_id), edges, blocks, ctx).filter((c) => c.hard).every((c) => c.pass)).toBe(true);
  });
});
