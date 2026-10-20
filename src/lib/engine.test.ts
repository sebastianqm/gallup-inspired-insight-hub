import { describe, expect, it } from "vitest";
import { blockEffects, buildSequence, eligibleBlocks, replacementOptions, runValidators, scoreBlock, type Block, type Edge } from "./engine";

const mk = (id: string, item: string, dur: number, extra: Partial<Block> = {}): Block => ({
  block_id: id, name: id, q12_item: item, duration_minutes: dur, evidence_source_ids: [], eligibility_rules: {}, exclusion_rules: {}, status: "active", ...extra,
});
const blocks = [
  mk("REC_01", "Q04", 10),
  mk("REC_02", "Q04", 15, { evidence_source_ids: ["SRC_001"], eligibility_rules: { focus_item: "Q04", min_respondents: 5 } }),
  mk("REC_03", "Q04", 20, { exclusion_rules: { team_size_below: 4 } }),
  mk("FUP_01", "any", 5),
  mk("FUP_02", "any", 30),
  mk("CLR_01", "Q01", 15, { status: "draft" }),
];
const edges: Edge[] = [
  { from_block_id: "REC_01", to_block_id: "REC_02" }, { from_block_id: "REC_01", to_block_id: "REC_03" },
  { from_block_id: "REC_02", to_block_id: "FUP_01" }, { from_block_id: "REC_03", to_block_id: "FUP_01" },
  { from_block_id: "FUP_01", to_block_id: "FUP_02" },
];
const ctx = { focusItem: "Q04", respondents: 11, headcount: 11, suppressed: false };

describe("engine", () => {
  it("score_final = 0.4 relevance + 0.3 evidence + 0.2 effort + 0.1 learned", () => {
    expect(scoreBlock(blocks[1]!, "Q04", ["SRC_001"]).score_final).toBe(0.85);
  });
  it("draft blocks are never eligible", () => {
    expect(eligibleBlocks(blocks, edges, { ...ctx, focusItem: "Q01" }).map((b) => b.block_id)).not.toContain("CLR_01");
  });
  it("REC_02 requires at least 5 respondents", () => {
    expect(eligibleBlocks(blocks, edges, { ...ctx, respondents: 4 }).map((b) => b.block_id)).not.toContain("REC_02");
  });
  it("REC_03 is excluded for teams below 4 people", () => {
    expect(eligibleBlocks(blocks, edges, { ...ctx, headcount: 3 }).map((b) => b.block_id)).not.toContain("REC_03");
  });
  it("sequence follows the graph, has 1-3 blocks and ends with FUP_01", () => {
    const el = eligibleBlocks(blocks, edges, ctx);
    const seq = buildSequence(el.map((b) => scoreBlock(b, "Q04", ["SRC_001"])), edges);
    expect(seq).toEqual(["REC_02", "FUP_01"]);
  });
  it("replace only offers graph-valid eligible blocks", () => {
    const el = eligibleBlocks(blocks, edges, ctx);
    expect(replacementOptions(["REC_02", "FUP_01"], 0, el, edges).map((b) => b.block_id)).toEqual(["REC_03"]);
  });
  it("privacy validator fails below 5 respondents", () => {
    const v = runValidators({ seq: ["REC_02"], role: "Manager", blocks, eligible: blocks, edges, sourceIds: ["SRC_001"], rationale: "", ctx: { ...ctx, respondents: 4 } });
    expect(v.find((x) => x.name === "privacy")!.pass).toBe(false);
  });
  it("claim validator rejects causal wording", () => {
    const v = runValidators({ seq: ["REC_02"], role: "Manager", blocks, eligible: blocks, edges, sourceIds: ["SRC_001"], rationale: "This causes higher engagement", ctx });
    expect(v.find((x) => x.name === "claim")!.pass).toBe(false);
  });
  it("block effects are not reportable below 10 cycles", () => {
    expect(blockEffects([{ block_id: "REC_02", delta: 9 }])[0]!.reportable).toBe(false);
  });
});

import { checkManagerSequence } from "./engine";
describe("checkManagerSequence", () => {
  const edges = [{ from_block_id: "REC_02", to_block_id: "FUP_01" }, { from_block_id: "REC_01", to_block_id: "REC_02" }];
  const elig = ["REC_01", "REC_02", "FUP_01"];
  const hardOk = (seq: string[]) => checkManagerSequence(seq, elig, edges).filter((c) => c.hard).every((c) => c.pass);
  it("accepts a linked 3-block plan", () => expect(hardOk(["REC_01", "REC_02", "FUP_01"])).toBe(true));
  it("rejects more than 3 blocks", () => expect(hardOk(["REC_01", "REC_02", "FUP_01", "REC_01"])).toBe(false));
  it("rejects an empty plan", () => expect(hardOk([])).toBe(false));
  it("rejects steps not linked on the graph", () => expect(hardOk(["REC_02", "REC_01"])).toBe(false));
  it("rejects blocks not eligible for the team", () => expect(hardOk(["ID_09"])).toBe(false));
  it("flags missing follow-up as a soft warning only", () => {
    const c = checkManagerSequence(["REC_01", "REC_02"], elig, edges);
    expect(c.find((x) => x.name === "followup")!.pass).toBe(false);
    expect(hardOk(["REC_01", "REC_02"])).toBe(true);
  });
});
