// Pure helpers that turn a Data Agent result table into a chart, and strip model-written chart code.
import { humanColumn, humanValue, type ChatLocale } from "./chat-presentation.rules";
export type ChartRow = Record<string, string | number | boolean | null>;
export type ChartUnit = "score" | "percent" | "currency" | "count" | "hours" | "number";
export type ChartGroup = { unit: ChartUnit; label: string; series: string[]; domain: [number | "auto", number | "auto"] };
export type ChartSpec = { x: string; kind: "line" | "bar"; series: string[]; groups: ChartGroup[]; data: Record<string, string | number | null>[] };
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

/** Time series become lines; named categories become bars, never charts of internal IDs. */
export function chartFromRows(columns: string[], rows: ChartRow[], locale: ChatLocale = "en"): ChartSpec | null {
  if (rows.length < 2 || columns.length < 2) return null;
  const unique = (c: string) => new Set(rows.map(r => r[c])).size === rows.length;
  const time = columns.find((c) => unique(c) && rows.every((r) => typeof r[c] === "string" && DATE_LIKE.test(String(r[c]))))
    ?? columns.find((c) => unique(c) && X_NAME.test(c) && rows.every((r) => r[c] !== null && num(r[c]) === null));
  const x = time ?? columns.find(c => /^(item|item_id|focus_item|name|block_name|activity|category|status)$/.test(c) && rows.every(r => typeof r[c] === "string") && new Set(rows.map(r => r[c])).size === rows.length);
  if (!x) return null;
  const series = columns.filter((c) => c !== x && !/(^id$|_id$)/i.test(c) && rows.some((r) => num(r[c]) !== null) && rows.every((r) => r[c] === null || num(r[c]) !== null)).slice(0, 4);
  if (!series.length) return null;
  const groups: ChartGroup[] = [];
  for (const s of series) {
    const info = metric(s);
    // Unrecognized columns are isolated, not assumed to share a dimension.
    const group = info.unit === "number" ? undefined : groups.find((g) => g.unit === info.unit);
    if (group) group.series.push(s);
    else groups.push({ ...info, ...(info.unit === "number" ? { label: humanColumn(s, locale) } : {}), series: [s] });
  }
  const chronology = (v: unknown) => { const s = String(v); return /^H\d{6}$/.test(s) ? `${s.slice(1,5)}-${s.slice(5,7)}-01` : ({ W0: "2026-02-02", W1: "2026-03-30", W2: "2026-05-11" }[s] ?? s); };
  const ordered = time ? [...rows].sort((a,b) => chronology(a[x]).localeCompare(chronology(b[x]))) : rows;
  const data = ordered
    .map((r) => {
      const raw = String(r[x]);
      const label = DATE_LIKE.test(raw) ? new Date(raw.slice(0, 10) + "T00:00:00Z").toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : humanValue(x, raw, locale);
      return { [x]: label, ...Object.fromEntries(series.map((s) => [s, num(r[s])])) };
    });
  return { x, kind: time ? "line" : "bar", series, groups, data };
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
