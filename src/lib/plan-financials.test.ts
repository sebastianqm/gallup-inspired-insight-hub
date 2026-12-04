import { describe, expect, it } from "vitest";
import { planFinancials } from "./financial.rules";

describe("planFinancials", () => {
  const lines = [
    { plan_id: "P1", block_id: "REC_02", cost: 100, hours: 2 },
    { plan_id: "P1", block_id: "FUP_01", cost: 10, hours: 0.3 },
    { plan_id: "P2", block_id: "REC_02", cost: 100, hours: 2 },
    { block_id: null, label: "Program overhead", cost: 50 },
  ];
  const blocks = [{ blockId: "REC_02", planIds: ["P1", "P2"], impact: 600 }];
  it("splits a block's benefit across its plans and gives FUP none", () => {
    const [p1, p2] = planFinancials(lines, blocks);
    expect(p1!.benefit).toBe(300);
    expect(p1!.cost).toBe(110);
    expect(p1!.net).toBe(190);
    expect(p1!.blocks.find((b) => b.blockId === "FUP_01")!.benefit).toBe(0);
    expect(p2!.net).toBe(200);
  });
  it("annualizes every plan time-cost line without changing annual benefit", () => {
    const [p1, p2] = planFinancials(lines, blocks, 12 / 3);
    expect(p1!.cost).toBe(440);
    expect(p1!.benefit).toBe(300);
    expect(p1!.net).toBe(-140);
    expect(p1!.blocks[0]?.cost).toBe(400);
    expect(p2!.cost).toBe(400);
  });
  it("unknown cost makes plan cost and net unknown", () => {
    const [p] = planFinancials([{ plan_id: "P1", block_id: "X", cost: null }], []);
    expect(p!.cost).toBeNull();
    expect(p!.net).toBeNull();
  });
});
