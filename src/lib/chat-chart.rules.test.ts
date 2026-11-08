import { describe, expect, it } from "vitest";
import { chartFromRows, chartLayoutRequest, formatChartValue, stripCodeBlocks } from "./chat-chart.rules";

describe("chat charts", () => {
  it("interprets the user's two-axis request as a chart adjustment", () => {
    expect(chartLayoutRequest("Usa dos ejes porque las dimensiones so diferentes")).toBe("dual");
    expect(chartLayoutRequest("Use two axes")).toBe("dual");
    expect(chartLayoutRequest("Show separate charts")).toBe("separate");
    expect(chartLayoutRequest("Which Q12 item is lowest?")).toBeNull();
  });
  it("charts a Q05 score over six monthly waves", () => {
    const rows = ["2025-09-01", "2025-10-01", "2025-11-01", "2025-12-01", "2026-01-01", "2026-02-02"].map((d, i) => ({ wave_date: d, avg_score: 3 + i / 10 }));
    const c = chartFromRows(["wave_date", "avg_score"], rows);
    expect(c?.x).toBe("wave_date");
    expect(c?.series).toEqual(["avg_score"]);
    expect(c?.data).toHaveLength(6);
  });
  it("does not chart a single row", () => expect(chartFromRows(["wave_date", "avg_score"], [{ wave_date: "2025-09-01", avg_score: 3 }])).toBeNull());
  it("uses bars for Q12 comparisons rather than implying a trend", () => {
    const chart = chartFromRows(["item_id", "avg_score"], [{ item_id: "Q01", avg_score: 3 }, { item_id: "Q02", avg_score: 4 }]);
    expect(chart?.kind).toBe("bar");
    expect(chart?.groups[0]?.domain).toEqual([1, 5]);
  });
  it("keeps survey waves in chronological order", () => {
    const chart = chartFromRows(["wave_id", "mean_score"], [{wave_id:"W1", mean_score:4}, {wave_id:"H202601",mean_score:3}, {wave_id:"W0",mean_score:3.5}]);
    expect(chart?.data.map(r => r['mean_score'])).toEqual([3,3.5,4]);
  });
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
  it("shares one scale for compatible score series", () => {
    const c = chartFromRows(["month", "q05_score", "q06_score"], [{ month: "Jan", q05_score: 4.2, q06_score: 3.9 }, { month: "Feb", q05_score: 4.25, q06_score: 4 }]);
    expect(c?.groups).toHaveLength(1);
    expect(c?.groups[0]?.series).toEqual(["q05_score", "q06_score"]);
  });
  it("separates dollars and percentages without guessing from magnitude", () => {
    const c = chartFromRows(["month", "cost_usd", "roi_pct"], [{ month: "Jan", cost_usd: 4, roi_pct: 90 }, { month: "Feb", cost_usd: 5, roi_pct: 95 }]);
    expect(c?.groups.map(g => g.unit)).toEqual(["currency", "percent"]);
    expect(formatChartValue(90, "percent")).toBe("90%");
    expect(formatChartValue(4, "currency")).toBe("$4");
  });
  it("isolates unknown numeric dimensions and excludes identifiers", () => {
    const c = chartFromRows(["month", "team_id", "foo", "bar"], [{ month: "Jan", team_id: 1, foo: 4, bar: 90 }, { month: "Feb", team_id: 1, foo: 5, bar: 95 }]);
    expect(c?.series).toEqual(["foo", "bar"]);
    expect(c?.groups.map(g => g.series)).toEqual([["foo"], ["bar"]]);
  });
});

import { languageFollowUp } from "./chat-chart.rules";
describe("languageFollowUp", () => {
  it("detects short language follow-ups", () => {
    expect(languageFollowUp("En ingles")).toBe("English");
    expect(languageFollowUp("dámelo en inglés por favor")).toBe("English");
    expect(languageFollowUp("in Spanish")).toBe("Spanish");
    expect(languageFollowUp("traduce al español")).toBe("Spanish");
  });
  it("ignores real questions", () => {
    expect(languageFollowUp("How did Q05 change over the last six months for my team in the English office?")).toBeNull();
    expect(languageFollowUp("usa dos ejes")).toBeNull();
  });
});

import { languageFollowUp as lf } from "./chat-chart.rules";
import { it as it2, expect as ex2 } from "vitest";
it2("detects casual language follow-ups like 'Y en ingles?' and 'ingles'", () => {
  ex2(lf("Y en ingles?")).toBe("English");
  ex2(lf("ingles")).toBe("English");
});
