// Pure helpers that turn a Data Agent result table into a chart, and strip model-written chart code.
export type ChartRow = Record<string, string | number | boolean | null>;
export type ChartUnit = "score" | "percent" | "currency" | "count" | "hours" | "number";
export type ChartGroup = { unit: ChartUnit; label: string; series: string[]; domain: [number | "auto", number | "auto"] };
export type ChartSpec = { x: string; series: string[]; groups: ChartGroup[]; data: Record<string, string | number | null>[] };
export type ChartLayout = "separate" | "dual";

/** Presentation requests reuse the previous result; they are not new data questions. */
export function chartLayoutRequest(message: string): ChartLayout | null {
  const text = message.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/\b(dos ejes|doble eje|two axes|dual axis|dual axes)\b/.test(text)) return "dual";
  if (/\b(graficas separadas|graficos separados|separate charts|separate plots)\b/.test(text)) return "separate";
  return null;
}

/** Column semantics, never scale guessing from values (e.g. 4 dollars is not a score). */
function metric(column: string): Omit<ChartGroup, "series"> {
  const name = column.toLowerCase().replace(/[\s-]+/g, "_");
  if (/(^|_)(pct|percent|percentage|roi)(_|$)/.test(name)) return { unit: "percent", label: "Percent (%)", domain: ["auto", "auto"] };
  if (/(^|_)(usd|cost|impact|benefit|salary|revenue|saving|savings|dollars)(_|$)/.test(name)) return { unit: "currency", label: "Amount (USD)", domain: ["auto", "auto"] };
  if (/(^|_)(n|count|respondents?|responses?|participants?|employees?|members?|sample_size)(_|$)/.test(name)) return { unit: "count", label: "People / responses", domain: [0, "auto"] };
  if (/(^|_)(score|q\d{1,2})(_|$)/.test(name)) return { unit: "score", label: "Score (1–5)", domain: [1, 5] };
  if (/(^|_)(hours?|hrs)(_|$)/.test(name)) return { unit: "hours", label: "Hours", domain: [0, "auto"] };
  return { unit: "number", label: column.replace(/_/g, " "), domain: ["auto", "auto"] };
}

export function formatChartValue(value: number, unit: ChartUnit): string {
  if (unit === "currency") return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0, notation: Math.abs(value) >= 10000 ? "compact" : "standard" }).format(value);
  const formatted = new Intl.NumberFormat("en-US", { maximumFractionDigits: unit === "count" ? 0 : 2 }).format(value);
  return unit === "percent" ? `${formatted}%` : unit === "hours" ? `${formatted} h` : formatted;
}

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
  const series = columns.filter((c) => c !== x && !/(^id$|_id$)/i.test(c) && rows.some((r) => num(r[c]) !== null) && rows.every((r) => r[c] === null || num(r[c]) !== null)).slice(0, 4);
  if (!series.length) return null;
  const groups: ChartGroup[] = [];
  for (const s of series) {
    const info = metric(s);
    // Unrecognized columns are isolated, not assumed to share a dimension.
    const group = info.unit === "number" ? undefined : groups.find((g) => g.unit === info.unit);
    if (group) group.series.push(s);
    else groups.push({ ...info, series: [s] });
  }
  const data = [...rows]
    .sort((a, b) => String(a[x]).localeCompare(String(b[x])))
    .map((r) => {
      const raw = String(r[x]);
      const label = DATE_LIKE.test(raw) ? new Date(raw.slice(0, 10) + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }) : raw;
      return { [x]: label, ...Object.fromEntries(series.map((s) => [s, num(r[s])])) };
    });
  return { x, series, groups, data };
}

/** Removes fenced code blocks (e.g. mermaid) the model may write; the app draws charts itself. */
export function stripCodeBlocks(text: string): string {
  return text.replace(/```[\s\S]*?(```|$)/g, "").replace(/\n{3,}/g, "\n\n").trim();
}

export type AnswerLanguage = "English" | "Spanish" | "Portuguese";
/** Short "in English / en español / traduce" follow-ups re-ask the previous question in that language instead of being treated as a new question. */
export function languageFollowUp(message: string): AnswerLanguage | null {
  const text = message.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();
  if (text.split(" ").length > 8) return null;
  const lang: [AnswerLanguage, RegExp][] = [["English", /\b(ingles|english)\b/], ["Spanish", /\b(espanol|spanish|castellano)\b/], ["Portuguese", /\b(portugues|portuguese)\b/]];
  const found = lang.find(([, re]) => re.test(text));
  if (!found) return null;
  if (!/\b(en|in|al|to|into|traduce|traducir|traducelo|translate|responde|respondeme|dilo|dimelo|damelo|answer|reply|say|please|por favor|lo|it|ahora|now)\b/.test(text) && text.split(" ").length > 1) return null;
  return found[0];
}
export function withLanguage(question: string, language: AnswerLanguage): string {
  return `${question}\n\n(Please answer in ${language}.)`;
}
