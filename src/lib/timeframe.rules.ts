// Pure time frame rules for Home: which surveys a number uses, what it is compared with, and the benchmark.
// Suppressed rows (fewer than 5 respondents) are always skipped.

export type ScoreRow = { team_id: string; wave_id: string; item_id: string; respondents: number | null; mean_score: number | null; favorable_pct: number | null; suppressed: boolean | null };
export type WaveRow = { wave_id: string; wave_date: string };
export type TeamRow = { team_id: string; function: string | null };
export type RangeKey = "latest" | "3" | "6" | "12";
export type CompareKey = "previous" | "last_year" | "baseline";
export type BenchKey = "company" | "function" | "off";

export const RANGES: { key: RangeKey; n: number; label: string; short: string }[] = [
  { key: "latest", n: 1, label: "Latest survey", short: "Latest" },
  { key: "3", n: 3, label: "Last 3", short: "3" },
  { key: "6", n: 6, label: "Last 6", short: "6" },
  { key: "12", n: 12, label: "Last 12", short: "12" },
];
export const DEFAULT_RANGE: RangeKey = "6";
export const ITEM_IDS = Array.from({ length: 12 }, (_, i) => `Q${String(i + 1).padStart(2, "0")}`);
export const BASELINE_WAVE = "W0";
export const CHANGE_STEP = 0.02;
export const BELOW_BENCH = -0.05;
const EPS = 1e-9;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const ok = (r: ScoreRow) => !r.suppressed && r.mean_score != null && Number.isFinite(Number(r.mean_score));
const avg = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
const byDate = (waves: WaveRow[]) => [...waves].sort((a, b) => a.wave_date.localeCompare(b.wave_date) || a.wave_id.localeCompare(b.wave_id));

/** Waves where the team has all 12 items not suppressed, oldest first. */
export function fullSurveys(rows: ScoreRow[], teamId: string, waves: WaveRow[]): string[] {
  return byDate(waves).map((w) => w.wave_id).filter((w) => {
    const items = new Set(rows.filter((r) => r.team_id === teamId && r.wave_id === w && ok(r)).map((r) => r.item_id));
    return ITEM_IDS.every((i) => items.has(i));
  });
}

/** Waves where the team has this item not suppressed (includes pulses), oldest first. */
export function itemSurveys(rows: ScoreRow[], teamId: string, itemId: string, waves: WaveRow[]): string[] {
  const have = new Set(rows.filter((r) => r.team_id === teamId && r.item_id === itemId && ok(r)).map((r) => r.wave_id));
  return byDate(waves).map((w) => w.wave_id).filter((w) => have.has(w));
}

const monthOf = (waves: WaveRow[], id: string) => { const d = waves.find((w) => w.wave_id === id)?.wave_date ?? ""; return { y: Number(d.slice(0, 4)), m: Number(d.slice(5, 7)) }; };
const monthLabel = (waves: WaveRow[], id: string) => { const { y, m } = monthOf(waves, id); return y ? `${MONTHS[m - 1]} ${y}` : id; };

/** Real date label, e.g. "Sep 2025 to Feb 2026 · 6 surveys". */
export function windowLabel(ids: string[], waves: WaveRow[]): string {
  if (!ids.length) return "No surveys";
  const first = monthLabel(waves, ids[0]!), last = monthLabel(waves, ids[ids.length - 1]!);
  const span = first === last ? first : `${first} to ${last}`;
  return `${span} · ${ids.length} survey${ids.length === 1 ? "" : "s"}`;
}

export type Window = { ids: string[]; label: string; span: string };
const spanOf = (ids: string[], waves: WaveRow[]) => windowLabel(ids, waves).split(" · ")[0]!;

/** The viewing window: the last n of the given surveys. */
export function viewWindow(surveys: string[], range: RangeKey, waves: WaveRow[]): Window {
  const n = RANGES.find((r) => r.key === range)!.n;
  const ids = surveys.slice(-n);
  return { ids, label: windowLabel(ids, waves), span: spanOf(ids, waves) };
}

export type CompareWindow = Window & { available: boolean; reason: string | null };

/** The compared window, or why it is not available. */
export function compareWindow(surveys: string[], view: string[], compare: CompareKey, waves: WaveRow[]): CompareWindow {
  const none = (reason: string): CompareWindow => ({ ids: [], label: "Not available", span: "Not available", available: false, reason });
  if (!view.length) return none("No surveys in this time frame.");
  if (compare === "previous") {
    const start = surveys.indexOf(view[0]!);
    const before = surveys.slice(0, Math.max(0, start));
    if (before.length < view.length) return none(`Needs ${view.length} survey${view.length === 1 ? "" : "s"} before this window; only ${before.length} exist.`);
    const ids = before.slice(-view.length);
    return { ids, label: windowLabel(ids, waves), span: spanOf(ids, waves), available: true, reason: null };
  }
  if (compare === "last_year") {
    const ids: string[] = [];
    for (const v of view) {
      const { y, m } = monthOf(waves, v);
      const hit = surveys.find((s) => { const t = monthOf(waves, s); return t.y === y - 1 && t.m === m; });
      if (!hit) return none(`No survey in ${MONTHS[m - 1]} ${y - 1} to match ${MONTHS[m - 1]} ${y}.`);
      ids.push(hit);
    }
    return { ids, label: windowLabel(ids, waves), span: spanOf(ids, waves), available: true, reason: null };
  }
  if (!surveys.includes(BASELINE_WAVE)) return none("This team has no baseline survey.");
  if (view.length === 1 && view[0] === BASELINE_WAVE) return none("The window is the baseline itself.");
  const ids = [BASELINE_WAVE];
  return { ids, label: `Baseline · ${monthLabel(waves, BASELINE_WAVE)}`, span: `Baseline (${monthLabel(waves, BASELINE_WAVE)})`, available: true, reason: null };
}

/** Average over the window's waves of the group's per-wave value (teams averaged within each wave). */
export function itemValue(rows: ScoreRow[], teamIds: string[], itemId: string, waveIds: string[]): number | null {
  const per = waveIds.map((w) => avg(rows.filter((r) => r.wave_id === w && r.item_id === itemId && teamIds.includes(r.team_id) && ok(r)).map((r) => Number(r.mean_score)))).filter((v): v is number => v != null);
  return avg(per);
}

export function itemChange(rows: ScoreRow[], teamId: string, itemId: string, view: string[], cmp: string[]): number | null {
  const a = itemValue(rows, [teamId], itemId, view), b = cmp.length ? itemValue(rows, [teamId], itemId, cmp) : null;
  return a == null || b == null ? null : a - b;
}

/** Overall engagement: the 12-item average per wave, averaged over the window. */
export function engagement(rows: ScoreRow[], teamIds: string[], waveIds: string[]): number | null {
  return avg(waveIds.map((w) => avg(ITEM_IDS.map((i) => itemValue(rows, teamIds, i, [w])).filter((v): v is number => v != null))).filter((v): v is number => v != null));
}

/** Engagement per wave, for sparklines. */
export function engagementSeries(rows: ScoreRow[], teamIds: string[], waveIds: string[]): number[] {
  return waveIds.map((w) => engagement(rows, teamIds, [w])).filter((v): v is number => v != null);
}

/** Share of 4 and 5 answers (percent), averaged over the 12 items and the window. */
export function favorable(rows: ScoreRow[], teamIds: string[], waveIds: string[]): number | null {
  return avg(waveIds.map((w) => avg(rows.filter((r) => r.wave_id === w && teamIds.includes(r.team_id) && ok(r) && r.favorable_pct != null).map((r) => Number(r.favorable_pct)))).filter((v): v is number => v != null));
}
export function favorableSeries(rows: ScoreRow[], teamIds: string[], waveIds: string[]): number[] {
  return waveIds.map((w) => favorable(rows, teamIds, [w])).filter((v): v is number => v != null);
}

/** Respondents / headcount (percent) per wave. */
export function participationSeries(rows: ScoreRow[], teamId: string, headcount: number, waveIds: string[]): number[] {
  if (!headcount) return [];
  return waveIds.map((w) => { const r = rows.filter((x) => x.team_id === teamId && x.wave_id === w && ok(x)).map((x) => Number(x.respondents ?? 0)); return r.length ? Math.min(100, (Math.max(...r) / headcount) * 100) : null; }).filter((v): v is number => v != null);
}
export function participation(rows: ScoreRow[], teamId: string, headcount: number, waveIds: string[]): number | null {
  return avg(participationSeries(rows, teamId, headcount, waveIds));
}

export function itemsImproving(rows: ScoreRow[], teamId: string, view: string[], cmp: string[]): { up: number; down: number; total: number } {
  const ch = ITEM_IDS.map((i) => itemChange(rows, teamId, i, view, cmp)).filter((v): v is number => v != null);
  return { up: ch.filter((c) => c >= CHANGE_STEP - EPS).length, down: ch.filter((c) => c <= -CHANGE_STEP + EPS).length, total: ch.length };
}

export function itemsBelowBenchmark(rows: ScoreRow[], teamId: string, benchTeams: string[], view: string[]): number {
  return ITEM_IDS.filter((i) => { const t = itemValue(rows, [teamId], i, view), b = itemValue(rows, benchTeams, i, view); return t != null && b != null && t - b <= BELOW_BENCH + EPS; }).length;
}

/** Signed change bucket shared by headlines and KPI colors. */
export const direction = (change: number | null): "up" | "down" | "flat" => change == null ? "flat" : change >= CHANGE_STEP - EPS ? "up" : change <= -CHANGE_STEP + EPS ? "down" : "flat";

export type BenchOption = { key: BenchKey; label: string; short: string; available: boolean; reason: string | null; teamIds: string[] };

/** Company overall, same function (privacy: 3+ teams with 5+ respondents), or off. */
export function benchmarkOptions(rows: ScoreRow[], teams: TeamRow[], teamId: string, waveIds: string[]): BenchOption[] {
  const reported = (t: string) => rows.some((r) => r.team_id === t && waveIds.includes(r.wave_id) && ok(r));
  const company = teams.map((t) => t.team_id).filter(reported);
  const fn = teams.find((t) => t.team_id === teamId)?.function ?? null;
  const same = fn ? teams.filter((t) => t.function === fn).map((t) => t.team_id).filter(reported) : [];
  const fnOk = !!fn && same.length >= 3;
  return [
    { key: "company", label: "Company overall", short: "Company", available: company.length > 0, reason: company.length ? null : "No company results for these surveys.", teamIds: company },
    { key: "function", label: fn ? `${fn} teams` : "Same function", short: fn ?? "Function", available: fnOk, reason: fnOk ? null : `Fewer than 3 teams in ${fn ?? "this function"}. Comparing would expose another team's results.`, teamIds: fnOk ? same : [] },
    { key: "off", label: "Off", short: "Off", available: true, reason: null, teamIds: [] },
  ];
}
