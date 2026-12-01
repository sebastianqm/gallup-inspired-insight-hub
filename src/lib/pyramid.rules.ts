// Gallup engagement pyramid: the 12 elements grouped in four levels, built bottom-up.
// The manager should fix the lowest level that shows cracks before working on the levels above it.
export const PYRAMID = [
  { key: "basic", name: "Basic needs", question: "What do I get?", ids: ["Q01", "Q02"] },
  { key: "individual", name: "Individual", question: "What do I give?", ids: ["Q03", "Q04", "Q05", "Q06"] },
  { key: "teamwork", name: "Teamwork", question: "Do I belong?", ids: ["Q07", "Q08", "Q09", "Q10"] },
  { key: "growth", name: "Growth", question: "How can we grow?", ids: ["Q11", "Q12"] },
] as const;

export type LevelKey = (typeof PYRAMID)[number]["key"];
export type ItemScore = { id: string; team: number; company: number | null };
export type LevelHealth = "strong" | "watch" | "crack" | "unknown";
export type LevelResult = { key: LevelKey; name: string; question: string; ids: readonly string[]; mean: number | null; company: number | null; health: LevelHealth; weakest: string | null };

/** Item colors: below 3.5 needs attention, 3.5 to 3.99 steady, 4.0 and up strong. */
export const ATTENTION_BELOW = 3.5;
export const STRONG_FROM = 4.0;

const avg = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

export function itemHealth(s: ItemScore): Exclude<LevelHealth, "unknown"> {
  if (s.team < ATTENTION_BELOW) return "crack";
  if (s.team >= STRONG_FROM) return "strong";
  return "watch";
}

/** Level status is the worst item in the level, not the average. */
export function pyramidLevels(scores: ItemScore[]): LevelResult[] {
  return PYRAMID.map((l) => {
    const rows = scores.filter((s) => (l.ids as readonly string[]).includes(s.id) && Number.isFinite(s.team));
    const co = rows.map((r) => r.company).filter((c): c is number => c != null);
    const hs = rows.map(itemHealth);
    const health: LevelHealth = !rows.length ? "unknown" : hs.includes("crack") ? "crack" : hs.every((h) => h === "strong") ? "strong" : "watch";
    const weakest = [...rows].sort((a, b) => a.team - b.team || a.id.localeCompare(b.id))[0]?.id ?? null;
    return { key: l.key, name: l.name, question: l.question, ids: l.ids, mean: avg(rows.map((r) => r.team)), company: co.length === rows.length ? avg(co) : null, health, weakest };
  });
}

const LOWER_HALF = ["Q01", "Q02", "Q03", "Q04", "Q05", "Q06"];
export type Priority = { item: string; level: LevelKey; next: string | null; reason: "lower_half_first" | "all_twelve" };

/** Gallup Access LOW rule: lowest of Q01 to Q06 (tie: lower item number); only when all six are 4.0+ the lowest of all 12. One rule for Home, builder and recommender. */
export function pyramidPriority(scores: ItemScore[]): Priority | null {
  const valid = scores.filter((s) => Number.isFinite(s.team));
  const lower = valid.filter((s) => LOWER_HALF.includes(s.id));
  const allStrong = lower.length > 0 && lower.every((s) => s.team >= STRONG_FROM);
  const pool = lower.length && !allStrong ? lower : valid;
  const sorted = [...pool].sort((a, b) => a.team - b.team || a.id.localeCompare(b.id));
  const low = sorted[0];
  if (!low) return null;
  const lvl = PYRAMID.find((l) => (l.ids as readonly string[]).includes(low.id));
  if (!lvl) return null;
  return { item: low.id, level: lvl.key, next: sorted[1]?.id ?? null, reason: pool === lower ? "lower_half_first" : "all_twelve" };
}
