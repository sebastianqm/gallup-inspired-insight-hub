import { describe, it, expect } from "vitest";
import { dimensionOf, networkAt, timelineMonths } from "./block-network.rules";

const plans = [
  { created_at: "2026-02-16T00:00:00Z", status: "completed", blocks: [{ block_id: "B", position: 2 }, { block_id: "A", position: 1 }] },
  { created_at: "2026-05-01T00:00:00Z", status: "accepted", blocks: [{ block_id: "A", position: 1 }, { block_id: "B", position: 2 }, { block_id: "C", position: 3 }] },
  { created_at: "2026-04-01T00:00:00Z", status: "deleted", blocks: [{ block_id: "C", position: 1 }, { block_id: "A", position: 2 }] },
];

describe("block network", () => {
  it("maps Q12 items to Gallup dimensions", () => {
    expect([dimensionOf("Q02"), dimensionOf("Q03"), dimensionOf("Q10"), dimensionOf("Q11")]).toEqual(["basic", "individual", "teamwork", "growth"]);
  });
  it("only shows plan connections that existed at the date", () => {
    const early = networkAt([], plans, "2026-03-01T00:00:00Z");
    expect(early.map(l => l.key)).toEqual(["A>B"]);
    const late = networkAt([], plans, "2026-06-01T00:00:00Z");
    expect(late.find(l => l.key === "A>B")?.uses).toBe(2);
    expect(late.find(l => l.key === "A>B")?.completed).toBe(1);
    expect(late.some(l => l.key === "C>A")).toBe(false);
  });
  it("keeps design edges at every date", () => {
    expect(networkAt([{ from_block_id: "X", to_block_id: "Y" }], [], "2020-01-01T00:00:00Z")[0]?.design).toBe(true);
  });
  it("builds monthly checkpoints ending today", () => {
    const t = timelineMonths(plans, "2026-05-10T00:00:00Z");
    expect(t.length).toBe(4);
    expect(t.at(-1)).toBe("2026-05-10T00:00:00.000Z");
  });
});

import { sequenceStages, forceLayout } from "./block-network.rules";
describe("sequence view", () => {
  it("places blocks by their average plan position", () => {
    const links = networkAt([], plans, "2026-06-01T00:00:00Z");
    const s = sequenceStages(["A", "B", "C"], links, plans, "2026-06-01T00:00:00Z");
    expect([s.get("A"), s.get("B"), s.get("C")]).toEqual([1, 2, 3]);
  });
  it("uses design-edge depth for unused blocks", () => {
    const links = networkAt([{ from_block_id: "X", to_block_id: "Y" }], [], "2026-06-01T00:00:00Z");
    expect(sequenceStages(["X", "Y"], links, [], "2026-06-01T00:00:00Z").get("Y")).toBe(2);
  });
  it("force layout is deterministic", () => {
    const a = forceLayout(["A", "B"], () => 0, [], 800, 600), b = forceLayout(["A", "B"], () => 0, [], 800, 600);
    expect(a.get("A")).toEqual(b.get("A"));
  });
});
