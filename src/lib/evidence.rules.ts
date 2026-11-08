// One shared evidence rule for block and connection results (Follow-up change in the plan's Q12 area).
// Engagement only: never money, cost or financial impact.

export const MIN_EVIDENCE_RESULTS = 3;
export const DEFAULT_EVIDENCE_SD = 0.25;
export const MIN_EVIDENCE_SD = 0.15;
export const MIN_RESULTS_FOR_SD = 20;
/** z for a two-sided 80% band. */
export const BAND_Z = 1.28;

export type EvidenceLevel = "no_results" | "too_early" | "early_signal" | "consistent";
export type Evidence = { level: EvidenceLevel; n: number; direction: "improving" | "dropping" | null; label: string; usable: boolean };

/** SD of all comparable Follow-up changes (real and simulated); 0.25 below 20 results, never under 0.15. */
export function evidenceSd(deltas: number[]): number {
  const xs = deltas.filter((d) => Number.isFinite(d));
  if (xs.length < MIN_RESULTS_FOR_SD) return DEFAULT_EVIDENCE_SD;
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (xs.length - 1));
  return Math.max(MIN_EVIDENCE_SD, sd);
}

export function evidenceLevel(n: number, avg: number | null, sd: number = DEFAULT_EVIDENCE_SD): Evidence {
  const count = Math.max(0, Math.floor(Number(n) || 0));
  const s = Math.max(MIN_EVIDENCE_SD, sd);
  if (count === 0) return { level: "no_results", n: 0, direction: null, label: "No results yet", usable: false };
  if (count < MIN_EVIDENCE_RESULTS || avg === null || !Number.isFinite(avg)) return { level: "too_early", n: count, direction: null, label: "Too early", usable: false };
  if (Math.abs(avg) > (BAND_Z * s) / Math.sqrt(count)) {
    const direction = avg > 0 ? "improving" : "dropping";
    return { level: "consistent", n: count, direction, label: `Consistent, ${direction}`, usable: true };
  }
  return { level: "early_signal", n: count, direction: null, label: "Early signal", usable: true };
}
/** Pill text: level plus number of results. */
export const evidencePill = (e: Evidence) => e.level === "no_results" ? e.label : `${e.label} · ${e.n} result${e.n === 1 ? "" : "s"}`;

export type ConnectionStat = { from_block_id: string | null; to_block_id: string | null; focus_item: string | null; outcomes: number | null; avg_change: number | null };
/** Strength counts only from 3 comparable results: clamp(avg/0.4, ±0.5) × n/(n+3). */
export function connectionStrength(stat: Pick<ConnectionStat, "outcomes" | "avg_change"> | null | undefined): number {
  const n = Number(stat?.outcomes ?? 0);
  const avg = stat?.avg_change;
  if (n < MIN_EVIDENCE_RESULTS || avg === null || avg === undefined) return 0;
  const clamped = Math.max(-0.5, Math.min(0.5, Number(avg) / 0.4));
  return clamped * (n / (n + 3));
}
/** Lookup for one focus item: strengthOf(from, to). */
export function strengthLookup(stats: ConnectionStat[], focus: string) {
  const map = new Map(stats.filter((s) => s.focus_item === focus && s.from_block_id && s.to_block_id).map((s) => [`${s.from_block_id}>${s.to_block_id}`, s]));
  return { strength: (from: string, to: string) => connectionStrength(map.get(`${from}>${to}`)), stat: (from: string, to: string) => map.get(`${from}>${to}`) ?? null };
}
