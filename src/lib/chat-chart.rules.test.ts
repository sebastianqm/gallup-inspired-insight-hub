import { describe, expect, it } from "vitest";
import { chartFromRows, stripCodeBlocks } from "./chat-chart.rules";

describe("chat charts", () => {
  it("charts a Q05 score over six monthly waves", () => {
    const rows = ["2025-09-01", "2025-10-01", "2025-11-01", "2025-12-01", "2026-01-01", "2026-02-02"].map((d, i) => ({ wave_date: d, avg_score: 3 + i / 10 }));
    const c = chartFromRows(["wave_date", "avg_score"], rows);
    expect(c?.x).toBe("wave_date");
    expect(c?.series).toEqual(["avg_score"]);
    expect(c?.data).toHaveLength(6);
  });
  it("does not chart a single row", () => expect(chartFromRows(["wave_date", "avg_score"], [{ wave_date: "2025-09-01", avg_score: 3 }])).toBeNull());
  it("does not chart rows without a time column", () => expect(chartFromRows(["item", "avg_score"], [{ item: "Q01", avg_score: 3 }, { item: "Q02", avg_score: 4 }])).toBeNull());
  it("keeps hidden (under 5) values as gaps", () => expect(chartFromRows(["wave_date", "avg_score"], [{ wave_date: "2025-09-01", avg_score: null }, { wave_date: "2025-10-01", avg_score: 4 }])?.data[0]?.["avg_score"]).toBeNull());
  it("removes mermaid code from the answer", () => expect(stripCodeBlocks("Chart:\n```mermaid\nxychart-beta\n```\nDone")).toBe("Chart:\n\nDone"));
  it("separates a 4.25 engagement score from 90 participants", () => {
    const c = chartFromRows(["wave_date", "avg_score", "participants"], [
      { wave_date: "2026-01-01", avg_score: 4.22, participants: 80 },
      { wave_date: "2026-02-01", avg_score: 4.25, participants: 90 },
    ]);
    expect(c?.groups).toEqual([
      { unit: "score", label: "Score (1–5)", series: ["avg_score"], domain: [1, 5] },
      { unit: "count", label: "People / responses", series: ["participants"], domain: [0, "auto"] },
    ]);
  });
});
