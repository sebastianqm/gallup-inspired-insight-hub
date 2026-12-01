import { describe, expect, it } from "vitest";
import { pyramidLevels, pyramidPriority, type ItemScore } from "./pyramid.rules";

const all = (v: number, co: number | null = null): ItemScore[] => Array.from({ length: 12 }, (_, i) => ({ id: `Q${String(i + 1).padStart(2, "0")}`, team: v, company: co }));
const set = (s: ItemScore[], id: string, team: number) => s.map((x) => (x.id === id ? { ...x, team } : x));

describe("gallup pyramid priority", () => {
  it("fixes a cracked foundation before a lower score higher up", () => {
    const s = set(set(all(4.3), "Q02", 3.7), "Q11", 3.2);
    expect(pyramidPriority(s)).toEqual({ level: "basic", item: "Q02", reason: "foundation" });
  });
  it("trailing the company counts as a crack", () => {
    const s = set(all(4.3, 4.3), "Q05", 4.0);
    expect(pyramidPriority(s)).toEqual({ level: "individual", item: "Q05", reason: "foundation" });
  });
  it("with no cracks picks the lowest item", () => {
    const s = set(all(4.4), "Q09", 4.0);
    expect(pyramidPriority(s)).toEqual({ level: "teamwork", item: "Q09", reason: "lowest" });
  });
  it("returns null without data and unknown levels", () => {
    expect(pyramidPriority([])).toBeNull();
    expect(pyramidLevels([]).every((l) => l.health === "unknown")).toBe(true);
  });
});
