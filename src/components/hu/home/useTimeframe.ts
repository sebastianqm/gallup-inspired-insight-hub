import { useMemo } from "react";
import * as tf from "@/lib/timeframe.rules";
import { pyramidPriority, type ItemScore } from "@/lib/pyramid.rules";
import { useHomeFilters } from "./HomeFilters";

type Plan = { plan_id: string; accepted_at?: string | null; is_simulated?: boolean | null };
const COMPARES: { key: tf.CompareKey; label: string; short: string; note: string }[] = [
  { key: "previous", label: "Previous period", short: "Previous", note: "Same length, right before" },
  { key: "last_year", label: "Same period last year", short: "Last year", note: "Same months, 12 months earlier" },
  { key: "baseline", label: "Baseline", short: "Baseline", note: "Your baseline survey" },
];

/** Everything the Home top needs, derived from the shared filters by the pure time frame rules. */
export function useTimeframe(input: { teamId: string; headcount: number; rows: tf.ScoreRow[]; waves: tf.WaveRow[]; teams: tf.TeamRow[]; plans: Plan[]; planNo: (id: string) => number | null }) {
  const f = useHomeFilters();
  const { teamId, headcount, rows, waves, teams, plans, planNo } = input;
  return useMemo(() => {
    const surveys = tf.fullSurveys(rows, teamId, waves);
    const view = tf.viewWindow(surveys, f.range, waves);
    const compareOptions = COMPARES.map((c) => ({ ...c, win: tf.compareWindow(surveys, view.ids, c.key, waves) }));
    const chosen = compareOptions.find((c) => c.key === f.compare)!;
    const cmpOpt = chosen.win.available ? chosen : compareOptions.find((c) => c.win.available) ?? chosen;
    const cmp = cmpOpt.win;
    const benchOptions = tf.benchmarkOptions(rows, teams, teamId, view.ids);
    const pickedBench = benchOptions.find((b) => b.key === f.bench)!;
    const bench = pickedBench.available ? pickedBench : benchOptions[0]!.available ? benchOptions[0]! : benchOptions[2]!;
    const benchOn = bench.key !== "off";
    const rangeOptions = tf.RANGES.map((r) => ({ ...r, available: surveys.length >= r.n, reason: surveys.length >= r.n ? null : `Your team has only ${surveys.length} full survey${surveys.length === 1 ? "" : "s"}.` }));

    const eng = tf.engagement(rows, [teamId], view.ids);
    const engCmp = cmp.available ? tf.engagement(rows, [teamId], cmp.ids) : null;
    const engBench = benchOn ? tf.engagement(rows, bench.teamIds, view.ids) : null;
    const fav = tf.favorable(rows, [teamId], view.ids);
    const favCmp = cmp.available ? tf.favorable(rows, [teamId], cmp.ids) : null;
    const favBench = benchOn ? tf.favorable(rows, bench.teamIds, view.ids) : null;
    const part = tf.participation(rows, teamId, headcount, view.ids);
    const partCmp = cmp.available ? tf.participation(rows, teamId, headcount, cmp.ids) : null;
    const moves = cmp.available ? tf.itemsImproving(rows, teamId, view.ids, cmp.ids) : null;
    const below = benchOn ? tf.itemsBelowBenchmark(rows, teamId, bench.teamIds, view.ids) : null;

    const itemScores: ItemScore[] = tf.ITEM_IDS.map((id) => ({ id, team: tf.itemValue(rows, [teamId], id, view.ids) ?? NaN, company: benchOn ? tf.itemValue(rows, bench.teamIds, id, view.ids) : null })).filter((s) => Number.isFinite(s.team));
    const priority = pyramidPriority(itemScores);

    // Timeline strip: the last 24 full surveys, with this team's real accepted plans marked.
    const strip = surveys.slice(-24);
    const dateOf = (id: string) => waves.find((w) => w.wave_id === id)?.wave_date ?? "";
    const marks: Record<string, number[]> = {};
    for (const p of plans) {
      if (!p.accepted_at || p.is_simulated) continue;
      const at = p.accepted_at.slice(0, 10);
      const cell = [...strip].reverse().find((w) => dateOf(w) <= at);
      const n = planNo(p.plan_id);
      if (cell && n != null) (marks[cell] ??= []).push(n);
    }
    const cells = strip.map((id) => ({ id, label: tf.windowLabel([id], waves).split(" · ")[0]!, state: view.ids.includes(id) ? "view" as const : cmp.available && cmp.ids.includes(id) ? "compare" as const : "rest" as const, plans: (marks[id] ?? []).sort((a, b) => a - b) }));

    return {
      surveys, view, cmp, cmpOpt, compareOptions, rangeOptions, benchOptions, bench, benchOn, itemScores, priority, cells,
      kpis: {
        engagement: { value: eng, change: eng != null && engCmp != null ? eng - engCmp : null, bench: engBench, series: tf.engagementSeries(rows, [teamId], view.ids) },
        favorable: { value: fav, change: fav != null && favCmp != null ? fav - favCmp : null, bench: favBench, series: tf.favorableSeries(rows, [teamId], view.ids) },
        participation: { value: part, change: part != null && partCmp != null ? part - partCmp : null, series: tf.participationSeries(rows, teamId, headcount, view.ids) },
        items: { moves, below },
      },
    };
  }, [f.range, f.compare, f.bench, rows, waves, teams, plans, teamId, headcount, planNo]);
}
export type TimeframeModel = ReturnType<typeof useTimeframe>;
