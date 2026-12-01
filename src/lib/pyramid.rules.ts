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

/** An item has a crack below this score, or when it trails the company. */
export const CRACK_SCORE = 3.8;
export const STRONG_SCORE = 4.2;

const avg = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

export function itemHealth(s: ItemScore): Exclude<LevelHealth, "unknown"> {
  if (s.team < CRACK_SCORE || (s.company != null && s.team < s.company - 0.05)) return "crack";
  if (s.team >= STRONG_SCORE) return "strong";
  return "watch";
}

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

/** Where to work first: the weakest item of the lowest cracked level; otherwise the lowest item overall. */
export function pyramidPriority(scores: ItemScore[]): { level: LevelKey; item: string; reason: "foundation" | "lowest" } | null {
  const levels = pyramidLevels(scores);
  const cracked = levels.find((l) => l.health === "crack" && l.weakest);
  if (cracked) return { level: cracked.key, item: cracked.weakest!, reason: "foundation" };
  const valid = scores.filter((s) => Number.isFinite(s.team));
  const low = [...valid].sort((a, b) => a.team - b.team || a.id.localeCompare(b.id))[0];
  if (!low) return null;
  const lvl = PYRAMID.find((l) => (l.ids as readonly string[]).includes(low.id));
  return lvl ? { level: lvl.key, item: low.id, reason: "lowest" } : null;
}
