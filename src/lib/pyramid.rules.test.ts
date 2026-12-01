import { describe, expect, it } from "vitest";
import { itemHealth, pyramidLevels, pyramidPriority, type ItemScore } from "./pyramid.rules";

const all = (v: number): ItemScore[] => Array.from({ length: 12 }, (_, i) => ({ id: `Q${String(i + 1).padStart(2, "0")}`, team: v, company: null }));
const set = (s: ItemScore[], id: string, team: number) => s.map((x) => (x.id === id ? { ...x, team } : x));

describe("Gallup priority (LOW rule)", () => {
  it("Q04 lowest of Q01-Q06 wins even when Q11 is lower overall", () => {
    const s = set(set(set(all(4.2), "Q04", 3.6), "Q02", 3.9), "Q11", 3.1);
    expect(pyramidPriority(s)).toEqual({ item: "Q04", level: "individual", next: "Q02", reason: "lower_half_first" });
  });
  it("when Q01-Q06 are all 4.0 or more, picks the lowest of all 12", () => {
    const s = set(set(set(all(4.3), "Q06", 4.0), "Q11", 3.1), "Q09", 3.8);
    expect(pyramidPriority(s)).toEqual({ item: "Q11", level: "growth", next: "Q09", reason: "all_twelve" });
  });
  it("a tie goes to the lower item number", () => {
    const s = set(set(all(4.2), "Q05", 3.4), "Q03", 3.4);
    expect(pyramidPriority(s)?.item).toBe("Q03");
    expect(pyramidPriority(s)?.next).toBe("Q05");
  });
  it("returns null without data", () => {
    expect(pyramidPriority([])).toBeNull();
    expect(pyramidLevels([]).every((l) => l.health === "unknown")).toBe(true);
  });
});

describe("item and level colors", () => {
  it("below 3.5 attention, 3.5-3.99 steady, 4.0+ strong", () => {
    expect(itemHealth({ id: "Q01", team: 3.49, company: null })).toBe("crack");
    expect(itemHealth({ id: "Q01", team: 3.5, company: null })).toBe("watch");
    expect(itemHealth({ id: "Q01", team: 3.99, company: null })).toBe("watch");
    expect(itemHealth({ id: "Q01", team: 4.0, company: null })).toBe("strong");
  });
  it("level status is the worst item, not the average", () => {
    const s = set(all(4.5), "Q02", 3.4); // basic avg 3.95 but one item needs attention
    expect(pyramidLevels(s).find((l) => l.key === "basic")?.health).toBe("crack");
  });
});
