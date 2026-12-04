import { describe, expect, it } from "vitest";
import { blockEffects, buildSequence, canStartBlock, checkManagerSequence, compareScored, eligibleBlocks, historySentence, learnedScore, MAX_TRIAL_LINKS, planSizeOk, reachable, replacementOptions, runValidators, scoreBlock, trialLinksIn, type Block, type Edge } from "./engine";
import { followUpDate, isPulseClosed, isPulseOpen, pulseWindow, DEFAULT_MEASUREMENT_WINDOW_WEEKS, PULSE_WINDOW_DAYS } from "./lifecycle.rules";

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
    // CLR_03 -> CLR_04 -> PRG_01: a later block may target another area (Q11) once its prior block is in the plan.
    expect(seq).toEqual(["CLR_03", "CLR_04", "PRG_01"]);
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
  it("block effects are not reportable below 3 results", () => {
    expect(blockEffects([{ block_id: "REC_02", delta: 9 }, { block_id: "REC_02", delta: 9 }])[0]!.reportable).toBe(false);
    expect(blockEffects([1, 2, 3].map(() => ({ block_id: "REC_02", delta: 0.3 })), 0.24)[0]).toMatchObject({ reportable: true, evidence: "Consistent, improving" });
  });
});

describe("plan starters and size rules", () => {
  it("only a focus-item block can start a plan", () => {
    expect(canStartBlock(blocks[4]!, ctx)).toBe(true); // REC_02 targets Q04
    expect(canStartBlock(blocks[0]!, ctx)).toBe(false); // CLR_03 targets Q01
  });
  it("an optional add-on can never start a plan", () => {
    expect(canStartBlock(blocks[5]!, ctx)).toBe(false); // REC_03 is optional
  });
  it("a later block may target any area as long as it is reachable", () => {
    const el = eligibleBlocks(blocks, edges, ctx);
    const seq = buildSequence(el.map((b) => scoreBlock(b, "Q04", ["SRC_111"])), edges, blocks, ctx);
    // REC_03 (Q04 add-on) follows REC_02 through the graph.
    expect(seq).toEqual(["REC_02", "REC_03"]);
  });
  it("plan size is 1 to 3, or exactly 5 with an exception — never 4", () => {
    expect(planSizeOk(1)).toBe(true);
    expect(planSizeOk(3)).toBe(true);
    expect(planSizeOk(4)).toBe(false);
    expect(planSizeOk(4, true)).toBe(false);
    expect(planSizeOk(5)).toBe(false);
    expect(planSizeOk(5, true)).toBe(true);
    expect(planSizeOk(6, true)).toBe(false);
  });
  it("checkManagerSequence rejects a 5-block plan without the exception flag", () => {
    const elig = blocks.filter((b) => b.status === "active").map((b) => b.block_id);
    const seq = ["CLR_03", "CLR_04", "PRG_01", "REC_02", "REC_03"];
    const noExc = checkManagerSequence(seq, elig, edges, blocks, { ...ctx, focusItem: "Q01" });
    expect(noExc.find((c) => c.name === "size")!.pass).toBe(false);
    const withExc = checkManagerSequence(seq, elig, edges, blocks, { ...ctx, focusItem: "Q01" }, { sizeException: true });
    expect(withExc.find((c) => c.name === "size")!.pass).toBe(true);
  });
  it("the first block must target the focus area", () => {
    const elig = blocks.filter((b) => b.status === "active").map((b) => b.block_id);
    const c = checkManagerSequence(["CLR_03"], elig, edges, blocks, ctx);
    expect(c.find((x) => x.name === "first_focus")!.pass).toBe(false);
  });
});

describe("learned score and evidence tie-break", () => {
  it("learned score is 0.5 with no comparable outcomes", () => {
    expect(learnedScore(null, 0)).toBe(0.5);
  });
  it("learned score rises with positive history and shrinks toward 0.5 when observations are few", () => {
    const one = learnedScore(0.2, 1);
    const many = learnedScore(0.2, 30);
    expect(one).toBeGreaterThan(0.5);
    expect(many).toBeGreaterThan(one);
    expect(learnedScore(-0.2, 30)).toBeLessThan(0.5);
  });
  it("equal scores are tie-broken by evidence strength, then block id", () => {
    const byId = new Map([
      ["A", mk("A", "Q04", 10, { evidence_strength: "moderate" })],
      ["B", mk("B", "Q04", 10, { evidence_strength: "strong" })],
    ]);
    const scored = [scoreBlock(byId.get("A")!, "Q04", []), scoreBlock(byId.get("B")!, "Q04", [])];
    const sorted = [...scored].sort(compareScored(byId, false));
    expect(sorted[0]!.block_id).toBe("B");
  });
  it("history sentence is non-causal and names the focus item", () => {
    expect(historySentence("REC_02", "Q04")).toContain("No past Q04 results");
    const s = historySentence("REC_02", "Q04", { times_in_plans: 4, completed: 3, partial: 1, not_done: 0, outcomes: 4, avg_change: 0.25 });
    expect(s).toContain("4 past Q04 plans");
    expect(s).toContain("observed after these plans");
    expect(s).not.toMatch(/caus|prov/i);
  });
});

describe("starter rules (prompt 2b fix)", () => {
  // Mirror of the real Q07/Q11 library rules that broke recommendations.
  const voi = [
    mk("VOI_02", "Q07", 15),
    mk("VOI_03", "Q07", 10, { eligibility_rules: { focus_item: "Q07", requires_prior_any: ["VOI_02"] } }),
    mk("PRG_02", "Q11", 20),
    mk("PRG_01", "Q11", 20, { eligibility_rules: { focus_item: "Q11", requires_prior_any: ["CLR_04", "DEV_01", "GRO_03"] } }),
    mk("CLR_04", "Q01", 20),
    mk("DEV_01", "Q06", 25),
  ];
  const voiEdges: Edge[] = [
    { from_block_id: "VOI_02", to_block_id: "VOI_03" },
    { from_block_id: "PRG_02", to_block_id: "PRG_01" },
  ];
  it("Q07 with no recent VOI_02 starts with VOI_02, not VOI_03, and passes its own checks", () => {
    const c = { focusItem: "Q07", respondents: 11, headcount: 11, suppressed: false };
    const el = eligibleBlocks(voi, voiEdges, c);
    // VOI_03 scores higher (shorter) but cannot start: it needs VOI_02 first.
    const seq = buildSequence(el.map((b) => scoreBlock(b, "Q07", [])), voiEdges, voi, c);
    expect(seq[0]).toBe("VOI_02");
    const v = runValidators({ seq, role: "Manager", blocks: voi, eligible: el, edges: voiEdges, sourceIds: [], rationale: "", ctx: c });
    expect(v.every((x) => x.pass)).toBe(true);
  });
  it("Q07 with VOI_02 completed 30 days ago may start with VOI_03", () => {
    const c = { focusItem: "Q07", respondents: 11, headcount: 11, suppressed: false, completedRecent: ["VOI_02"] };
    const el = eligibleBlocks(voi, voiEdges, c);
    const seq = buildSequence(el.map((b) => scoreBlock(b, "Q07", [])), voiEdges, voi, c);
    expect(seq[0]).toBe("VOI_03");
  });
  it("Q11 with no recent goal block starts with PRG_02, not PRG_01", () => {
    const c = { focusItem: "Q11", respondents: 11, headcount: 11, suppressed: false };
    const el = eligibleBlocks(voi, voiEdges, c);
    const seq = buildSequence(el.map((b) => scoreBlock(b, "Q11", [])), voiEdges, voi, c);
    expect(seq[0]).toBe("PRG_02");
    const v = runValidators({ seq, role: "Manager", blocks: voi, eligible: el, edges: voiEdges, sourceIds: [], rationale: "", ctx: c });
    expect(v.every((x) => x.pass)).toBe(true);
  });
  it("Q11 with DEV_01 completed 30 days ago may start with PRG_01", () => {
    const c = { focusItem: "Q11", respondents: 11, headcount: 11, suppressed: false, completedRecent: ["DEV_01"] };
    const el = eligibleBlocks(voi, voiEdges, c);
    const seq = buildSequence(el.map((b) => scoreBlock(b, "Q11", [])), voiEdges, voi, c);
    expect(seq[0]).toBe("PRG_01");
  });
});

describe("trial links (blocks mix like nodes)", () => {
  it("a trial link makes a block reachable", () => {
    const trial: Edge[] = [...edges, { from_block_id: "CLR_03", to_block_id: "REC_02", trial: true }];
    expect(reachable(trial, ["CLR_03"], "REC_02")).toBe(true);
    expect(reachable(edges, ["CLR_03"], "REC_02")).toBe(false);
  });
  it("a recommended plan uses at most one trial link", () => {
    expect(MAX_TRIAL_LINKS).toBe(1);
    const lib = [
      mk("A", "Q04", 10),
      mk("B", "Q05", 10),
      mk("C", "Q06", 10),
      mk("D", "Q07", 10),
    ];
    const trialEdges: Edge[] = [
      { from_block_id: "A", to_block_id: "B", trial: true },
      { from_block_id: "B", to_block_id: "C", trial: true },
      { from_block_id: "B", to_block_id: "D", trial: true },
    ];
    const c = { focusItem: "Q04", respondents: 11, headcount: 11, suppressed: false };
    const el = eligibleBlocks(lib, trialEdges, c);
    const seq = buildSequence(el.map((b) => scoreBlock(b, "Q04", [])), trialEdges, lib, c);
    expect(seq).toEqual(["A", "B"]); // C and D would need a second trial link
    expect(trialLinksIn(seq, trialEdges)).toEqual([{ from: "A", to: "B" }]);
  });
  it("a block already in another open plan of the team can still be recommended", () => {
    // Eligibility is team-context only; open-plan membership never excludes a block.
    const el = eligibleBlocks(blocks, edges, ctx).map((b) => b.block_id);
    expect(el).toContain("REC_02");
  });
  it("history sentence with no comparable result never prints a fake average", () => {
    const s = historySentence("REC_02", "Q04", { times_in_plans: 3, completed: 1, partial: 1, not_done: 1, outcomes: 0, avg_change: null });
    expect(s).toBe("History: REC_02 was in 3 past Q04 plans, completed 33% of the time; no comparable Q04 result yet.");
    expect(s).not.toContain("average");
  });
});

describe("follow-up pulse window", () => {
  it("opens on the follow-up date and closes 7 days later", () => {
    const w = pulseWindow("2026-03-01");
    expect(w.opens).toBe("2026-03-01");
    expect(w.closes).toBe("2026-03-08");
    expect(PULSE_WINDOW_DAYS).toBe(7);
    expect(isPulseOpen("2026-03-01", "2026-03-04")).toBe(true);
    expect(isPulseOpen("2026-03-01", "2026-02-28")).toBe(false);
    expect(isPulseOpen("2026-03-01", "2026-03-09")).toBe(false);
    expect(isPulseClosed("2026-03-01", "2026-03-09")).toBe(true);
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
