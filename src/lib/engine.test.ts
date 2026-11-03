import { describe, expect, it } from "vitest";
import { blockEffects, buildSequence, checkManagerSequence, eligibleBlocks, reachable, replacementOptions, runValidators, scoreBlock, type Block, type Edge } from "./engine";
import { followUpDate, DEFAULT_MEASUREMENT_WINDOW_WEEKS } from "./lifecycle.rules";

const mk = (id: string, item: string, dur: number, extra: Partial<Block> = {}): Block => ({
  block_id: id, name: id, q12_item: item, duration_minutes: dur, evidence_source_ids: [], eligibility_rules: {}, exclusion_rules: {}, status: "active", ...extra,
});
// Mirror of the v1.0 library shape: no follow-up blocks, REL_03 standalone, add-on and requirement rules.
const blocks = [
  mk("CLR_03", "Q01", 10, { evidence_source_ids: ["SRC_101"] }),
  mk("CLR_04", "Q01", 20, { evidence_source_ids: ["SRC_103"] }),
  mk("RES_03", "Q02", 10),
  mk("RES_05", "Q02", 15, { exclusion_rules: { team_size_below: 3 } }),
  mk("REC_02", "Q04", 15, { evidence_source_ids: ["SRC_111"], eligibility_rules: { focus_item: "Q04", min_respondents: 5 } }),
  mk("REC_03", "Q04", 10, { eligibility_rules: { focus_item: "Q04", optional: true, requires_prior_any: ["REC_02"] }, exclusion_rules: { team_size_below: 4 } }),
  mk("PRG_01", "Q11", 20, { eligibility_rules: { focus_item: "Q11", requires_prior_any: ["CLR_04", "DEV_01", "GRO_03"] } }),
  mk("GRO_02", "Q12", 30, { eligibility_rules: { focus_item: "Q12", requires_in_plan_any: ["PRG_01", "PRG_02"] } }),
  mk("REL_03", "Q10", 20, { exclusion_rules: { team_size_below: 4 } }),
  mk("CLR_01", "Q01", 15, { status: "suspended" }),
];
const edges: Edge[] = [
  { from_block_id: "CLR_03", to_block_id: "CLR_04" },
  { from_block_id: "CLR_04", to_block_id: "PRG_01" },
  { from_block_id: "RES_03", to_block_id: "RES_05" },
  { from_block_id: "REC_02", to_block_id: "REC_03" },
  { from_block_id: "GRO_02", to_block_id: "PRG_01" },
];
const ctx = { focusItem: "Q04", respondents: 11, headcount: 11, suppressed: false };

describe("engine", () => {
  it("score_final = 0.4 relevance + 0.3 evidence + 0.2 effort + 0.1 learned", () => {
    expect(scoreBlock(blocks[4]!, "Q04", ["SRC_111"]).score_final).toBe(0.85);
  });
  it("suspended blocks are never eligible", () => {
    expect(eligibleBlocks(blocks, edges, { ...ctx, focusItem: "Q01" }).map((b) => b.block_id)).not.toContain("CLR_01");
  });
  it("REC_02 requires at least 5 respondents", () => {
    expect(eligibleBlocks(blocks, edges, { ...ctx, respondents: 4 }).map((b) => b.block_id)).not.toContain("REC_02");
  });
  it("REC_03 is excluded for teams below 4 people", () => {
    expect(eligibleBlocks(blocks, edges, { ...ctx, headcount: 3 }).map((b) => b.block_id)).not.toContain("REC_03");
  });
  it("a block with no graph edges is eligible as a single-block plan", () => {
    expect(eligibleBlocks(blocks, edges, { ...ctx, focusItem: "Q10" }).map((b) => b.block_id)).toContain("REL_03");
  });
  it("sequence follows the graph and never contains a follow-up block", () => {
    const el = eligibleBlocks(blocks, edges, ctx);
    const seq = buildSequence(el.map((b) => scoreBlock(b, "Q04", ["SRC_111"])), edges, blocks, ctx);
    expect(seq).toEqual(["REC_02", "REC_03"]);
    expect(seq.some((s) => s.startsWith("FUP"))).toBe(false);
  });
  it("an optional block never starts a recommended plan", () => {
    const el = eligibleBlocks(blocks, edges, ctx);
    const seq = buildSequence(el.map((b) => scoreBlock(b, "Q04", ["SRC_111"])), edges, blocks, ctx);
    expect(seq[0]).not.toBe("REC_03");
  });
  it("requires_prior_any blocks are only added after their prior block", () => {
    const el = eligibleBlocks(blocks, edges, { ...ctx, focusItem: "Q01" });
    const seq = buildSequence(el.map((b) => scoreBlock(b, "Q01", ["SRC_101", "SRC_103"])), edges, blocks, { ...ctx, focusItem: "Q01" });
    // CLR_04 -> PRG_01 is on the graph, but PRG_01 requires a prior block and Q01 focus excludes it.
    expect(seq).toEqual(["CLR_04"]);
  });
  it("Basic Needs blocks rank first when Q01/Q02 is among the lowest items", () => {
    const el = eligibleBlocks(blocks, edges, { ...ctx, focusItem: "Q02" });
    const seq = buildSequence(el.map((b) => scoreBlock(b, "Q02", [])), edges, blocks, { ...ctx, focusItem: "Q02", lowestItems: ["Q02", "Q05", "Q09"] });
    expect(["RES_03", "RES_05"]).toContain(seq[0]);
  });
  it("reachable is transitive through the graph", () => {
    expect(reachable(edges, ["CLR_03"], "PRG_01")).toBe(true);
    expect(reachable(edges, ["REC_02"], "PRG_01")).toBe(false);
  });
  it("replace only offers graph-valid eligible blocks", () => {
    const el = eligibleBlocks(blocks, edges, ctx);
    expect(replacementOptions(["REC_02", "REC_03"], 0, el, edges).map((b) => b.block_id)).toEqual([]);
  });
  it("privacy validator fails below 5 respondents", () => {
    const v = runValidators({ seq: ["REC_02"], role: "Manager", blocks, eligible: blocks, edges, sourceIds: ["SRC_111"], rationale: "", ctx: { ...ctx, respondents: 4 } });
    expect(v.find((x) => x.name === "privacy")!.pass).toBe(false);
  });
  it("claim validator rejects causal wording", () => {
    const v = runValidators({ seq: ["REC_02"], role: "Manager", blocks, eligible: blocks, edges, sourceIds: ["SRC_111"], rationale: "This causes higher engagement", ctx });
    expect(v.find((x) => x.name === "claim")!.pass).toBe(false);
  });
  it("block effects are not reportable below 10 cycles", () => {
    expect(blockEffects([{ block_id: "REC_02", delta: 9 }])[0]!.reportable).toBe(false);
  });
});

describe("checkManagerSequence", () => {
  const elig = blocks.filter((b) => b.status === "active").map((b) => b.block_id);
  const hardOk = (seq: string[]) => checkManagerSequence(seq, elig, edges, blocks).filter((c) => c.hard).every((c) => c.pass);
  const check = (seq: string[], name: string) => checkManagerSequence(seq, elig, edges, blocks).find((c) => c.name === name);
  it("accepts a linked 2-block plan", () => expect(hardOk(["REC_02", "REC_03"])).toBe(true));
  it("accepts a single-block plan with no edges", () => expect(hardOk(["REL_03"])).toBe(true));
  it("rejects more than 3 blocks", () => expect(hardOk(["REC_02", "REC_03", "CLR_03", "CLR_04"])).toBe(false));
  it("rejects an empty plan", () => expect(hardOk([])).toBe(false));
  it("rejects steps not reachable from an earlier step", () => expect(hardOk(["REC_02", "CLR_03"])).toBe(false));
  it("rejects blocks not eligible for the team", () => expect(hardOk(["ID_09"])).toBe(false));
  it("requires_prior_any fails without the prior block and passes with it", () => {
    expect(check(["PRG_01"], "requires_prior")!.pass).toBe(false);
    expect(check(["CLR_04", "PRG_01"], "requires_prior")!.pass).toBe(true);
  });
  it("requires_prior_any accepts a block completed in the last 90 days", () => {
    const c = checkManagerSequence(["PRG_01"], elig, edges, blocks, { ...ctx, focusItem: "Q11", completedRecent: ["DEV_01"] });
    expect(c.find((x) => x.name === "requires_prior")!.pass).toBe(true);
  });
  it("requires_in_plan_any fails alone and passes with the companion block", () => {
    expect(check(["GRO_02"], "requires_in_plan")!.pass).toBe(false);
    expect(check(["GRO_02", "PRG_01"], "requires_in_plan")!.pass).toBe(true);
  });
  it("an optional add-on cannot be the first block", () => {
    expect(check(["REC_03"], "optional_first")!.pass).toBe(false);
    expect(check(["REC_02", "REC_03"], "optional_first")!.pass).toBe(true);
  });
  it("warns softly when Basic Needs should come first", () => {
    const c = checkManagerSequence(["REC_02"], elig, edges, blocks, { ...ctx, lowestItems: ["Q01", "Q04", "Q07"] });
    const soft = c.find((x) => x.name === "basic_needs_first")!;
    expect(soft.pass).toBe(false);
    expect(soft.hard).toBe(false);
  });
});

describe("followUpDate", () => {
  it("is the last due date plus 6 weeks by default", () => {
    const d = followUpDate([{ due_date: "2026-01-01" }, { due_date: "2026-02-01" }], []);
    expect(d).toBe("2026-03-15");
  });
  it("uses a longer block measurement window when set", () => {
    const d = followUpDate([{ due_date: "2026-02-01" }], [{ eligibility_rules: { measurement_window_weeks: 10 } }]);
    expect(d).toBe("2026-04-12");
  });
  it("falls back to today plus the default window when no due dates exist", () => {
    const from = new Date("2026-01-01T00:00:00Z");
    const d = followUpDate([], [], from);
    expect(d).toBe("2026-02-12");
    expect(DEFAULT_MEASUREMENT_WINDOW_WEEKS).toBe(6);
  });
});
