/** Pure rules for what the Coach remembers about a manager's shared notes, transcripts and audio. */
export type ForgetScope = "all" | "last";

const FORGET = /\b(olv[ií]d(a|alo|ate|es|ar)|no (lo |la |los |las )?recuerdes|no (lo |la )?guardes|borra (eso|esto|lo que te)|forget|don'?t (remember|keep|store))\b/i;
const REMINDER = /\b(no (?:te )?olvides|don'?t forget)\b/i;
const ALL = /\b(todo|todas?|todos|everything|all)\b/i;

/** A manager asking the Coach not to remember what they shared. */
export function forgetIntent(message: string): ForgetScope | null {
  if (REMINDER.test(message) || !FORGET.test(message)) return null;
  return ALL.test(message) ? "all" : "last";
}

export const MEMORY_LIMIT = 8;
export const MEMORY_CHARS = 1500;

/** Only items the manager has not asked to forget, newest first, trimmed for the Coach's context. */
export function memoryForContext(items: { title: string; kind: string; content: string; created_at: string; forgotten_at: string | null }[]) {
  return items
    .filter((m) => !m.forgotten_at)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, MEMORY_LIMIT)
    .map((m) => ({ kind: m.kind, title: m.title, date: m.created_at.slice(0, 10), text: m.content.length > MEMORY_CHARS ? `${m.content.slice(0, MEMORY_CHARS)}…` : m.content }));
}
