// Pure helpers that turn a Data Agent result table into a chart, and strip model-written chart code.
export type ChartRow = Record<string, string | number | boolean | null>;
export type ChartSpec = { x: string; series: string[]; data: Record<string, string | number | null>[] };

const DATE_LIKE = /^\d{4}-\d{2}(-\d{2})?/;
const X_NAME = /(date|month|wave|period|week|cycle|pulse|label)/i;

function num(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && /^-?\d+(\.\d+)?$/.test(v.trim())) return Number(v);
  return null;
}

/** Returns a chart only for time series: one date/wave column plus at least one numeric column and 2+ rows. */
export function chartFromRows(columns: string[], rows: ChartRow[]): ChartSpec | null {
  if (rows.length < 2 || columns.length < 2) return null;
  const x = columns.find((c) => rows.every((r) => typeof r[c] === "string" && DATE_LIKE.test(String(r[c]))))
    ?? columns.find((c) => X_NAME.test(c) && rows.every((r) => r[c] !== null && num(r[c]) === null));
  if (!x) return null;
  const series = columns.filter((c) => c !== x && !/(_id|^id$|^n$|count|respon)/i.test(c) && rows.some((r) => num(r[c]) !== null) && rows.every((r) => r[c] === null || num(r[c]) !== null));
  if (!series.length) return null;
  const data = [...rows]
    .sort((a, b) => String(a[x]).localeCompare(String(b[x])))
    .map((r) => {
      const raw = String(r[x]);
      const label = DATE_LIKE.test(raw) ? new Date(raw.slice(0, 10) + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }) : raw;
      return { [x]: label, ...Object.fromEntries(series.map((s) => [s, num(r[s])])) };
    });
  return { x, series: series.slice(0, 4), data };
}

/** Removes fenced code blocks (e.g. mermaid) the model may write; the app draws charts itself. */
export function stripCodeBlocks(text: string): string {
  return text.replace(/```[\s\S]*?(```|$)/g, "").replace(/\n{3,}/g, "\n\n").trim();
}
