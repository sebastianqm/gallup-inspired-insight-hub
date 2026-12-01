import { describe, expect, it } from "vitest";
import { benchmarkOptions, compareWindow, engagement, favorable, fullSurveys, itemChange, itemSurveys, itemValue, itemsBelowBenchmark, itemsImproving, viewWindow, windowLabel, type ScoreRow, type WaveRow } from "./timeframe.rules";
import { ITEM_IDS } from "./timeframe.rules";

const waves: WaveRow[] = [];
for (let i = 0; i < 24; i++) { const y = 2024 + Math.floor((i + 1) / 12), m = ((i + 1) % 12) + 1; waves.push({ wave_id: `H${y}${String(m).padStart(2, "0")}`, wave_date: `${y}-${String(m).padStart(2, "0")}-03` }); }
waves.push({ wave_id: "W0", wave_date: "2026-02-02" }, { wave_id: "W1", wave_date: "2026-03-30" }, { wave_id: "W2", wave_date: "2026-05-11" });
const hist = waves.filter((w) => w.wave_id !== "W1" && w.wave_id !== "W2");

const row = (team: string, wave: string, item: string, mean: number, extra: Partial<ScoreRow> = {}): ScoreRow => ({ team_id: team, wave_id: wave, item_id: item, respondents: 10, mean_score: mean, favorable_pct: 60, suppressed: false, ...extra });
function teamRows(team: string, value: (wave: number, item: number) => number) {
  const out: ScoreRow[] = [];
  hist.forEach((w, wi) => ITEM_IDS.forEach((it, ii) => out.push(row(team, w.wave_id, it, value(wi, ii)))));
  out.push(row(team, "W1", "Q04", 4.5), row(team, "W2", "Q04", 4.6));
  return out;
}
const A = teamRows("A", (w) => 3 + w * 0.02); // rises 0.02 per survey
const rows = [...A, ...teamRows("B", () => 4), ...teamRows("C", () => 3.5)];
const ids = fullSurveys(rows, "A", waves);

describe("surveys and windows", () => {
  it("full surveys are the 24 monthly waves plus baseline; pulses only count for their item", () => {
    expect(ids).toHaveLength(25);
    expect(ids.at(-1)).toBe("W0");
    expect(itemSurveys(rows, "A", "Q04", waves).slice(-2)).toEqual(["W1", "W2"]);
    expect(itemSurveys(rows, "A", "Q05", waves)).not.toContain("W1");
  });
  it("suppressed rows are skipped: a wave with one suppressed item is not a full survey", () => {
    const sup = rows.map((r) => (r.team_id === "A" && r.wave_id === "H202601" && r.item_id === "Q03" ? { ...r, suppressed: true } : r));
    expect(fullSurveys(sup, "A", waves)).not.toContain("H202601");
    expect(itemValue(sup, ["A"], "Q03", ["H202601"])).toBeNull();
  });
  it("every range option gives real labels; default Last 6 is Sep 2025 to Feb 2026", () => {
    expect(viewWindow(ids, "latest", waves).label).toBe("Feb 2026 · 1 survey");
    expect(viewWindow(ids, "3", waves).label).toBe("Dec 2025 to Feb 2026 · 3 surveys");
    expect(viewWindow(ids, "6", waves).label).toBe("Sep 2025 to Feb 2026 · 6 surveys");
    expect(viewWindow(ids, "12", waves).label).toBe("Mar 2025 to Feb 2026 · 12 surveys");
    expect(windowLabel([], waves)).toBe("No surveys");
  });
});

describe("compare with", () => {
  const v6 = viewWindow(ids, "6", waves).ids;
  it("previous period is the same number of surveys right before", () => {
    expect(compareWindow(ids, v6, "previous", waves).label).toBe("Mar 2025 to Aug 2025 · 6 surveys");
  });
  it("same period last year matches by month", () => {
    expect(compareWindow(ids, v6, "last_year", waves).label).toBe("Sep 2024 to Feb 2025 · 6 surveys");
  });
  it("baseline is W0, unavailable when the window is the baseline itself", () => {
    expect(compareWindow(ids, v6, "baseline", waves).ids).toEqual(["W0"]);
    const c = compareWindow(ids, ["W0"], "baseline", waves);
    expect(c.available).toBe(false);
    expect(c.reason).toMatch(/baseline itself/);
  });
  it("not enough history disables the option with a reason", () => {
    const short = ids.slice(-8);
    const p = compareWindow(short, short.slice(-6), "previous", waves);
    expect(p.available).toBe(false);
    expect(p.reason).toMatch(/only 2 exist/);
    const y = compareWindow(short, short.slice(-6), "last_year", waves);
    expect(y.available).toBe(false);
    expect(y.reason).toMatch(/No survey in Sep 2024/);
  });
});

describe("metrics", () => {
  const v = viewWindow(ids, "6", waves).ids, c = compareWindow(ids, v, "previous", waves).ids;
  it("item value, change and engagement", () => {
    expect(itemValue(rows, ["A"], "Q01", ["W0"])).toBeCloseTo(3 + 24 * 0.02);
    expect(itemChange(rows, "A", "Q01", v, c)).toBeCloseTo(0.12); // 6 surveys later at +0.02 each
    expect(engagement(rows, ["B"], v)).toBeCloseTo(4);
    expect(favorable(rows, ["A"], v)).toBeCloseTo(60);
  });
  it("benchmark averages teams within each wave", () => {
    expect(itemValue(rows, ["B", "C"], "Q01", v)).toBeCloseTo(3.75);
  });
  it("items improving (+0.02 or more), going down (-0.02 or less), below benchmark (-0.05 or less)", () => {
    expect(itemsImproving(rows, "A", v, c)).toEqual({ up: 12, down: 0, total: 12 });
    expect(itemsImproving(rows, "B", v, c)).toEqual({ up: 0, down: 0, total: 12 });
    expect(itemsImproving(rows, "A", c, v).down).toBe(12);
    expect(itemsBelowBenchmark(rows, "C", ["B", "C"], v)).toBe(12);
    expect(itemsBelowBenchmark(rows, "B", ["B", "C"], v)).toBe(0);
  });
});

describe("benchmark options", () => {
  const teams = [{ team_id: "A", function: "Store Operations" }, { team_id: "B", function: "Store Operations" }, { team_id: "C", function: "Finance" }];
  it("same function needs 3 teams with 5+ respondents", () => {
    const o = benchmarkOptions(rows, teams, "A", ["W0"]);
    expect(o.find((x) => x.key === "company")?.teamIds).toEqual(["A", "B", "C"]);
    const fn = o.find((x) => x.key === "function")!;
    expect(fn.available).toBe(false);
    expect(fn.reason).toBe("Fewer than 3 teams in Store Operations. Comparing would expose another team's results.");
    const three = benchmarkOptions(rows, teams.map((t) => ({ ...t, function: "Store Operations" })), "A", ["W0"]).find((x) => x.key === "function")!;
    expect(three.available).toBe(true);
    expect(three.label).toBe("Store Operations teams");
  });
  it("suppressed teams do not count toward the function", () => {
    const sup = rows.map((r) => (r.team_id === "C" ? { ...r, suppressed: true } : r));
    const t3 = teams.map((t) => ({ ...t, function: "Store Operations" }));
    expect(benchmarkOptions(sup, t3, "A", ["W0"]).find((x) => x.key === "function")!.available).toBe(false);
  });
});
