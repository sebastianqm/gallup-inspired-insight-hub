/** Decides when the Coach brings the Ask HuddleUp analyst into the conversation. Pure and tested. */
export type HandoffRoute = "data" | "evidence";

const EVIDENCE = /\b(evidencia|evidence|research|investigaci[oó]n|estudios?|studies|por qu[eé] funciona|why (does|would) (it|this) work|qu[eé] dice la ciencia)\b/i;
const DATA = /\b(puntaje|puntajes|score|scores|encuesta|encuestas|survey|surveys|pulso|pulse|resultados?|results?|tendencia|trend|datos|data|n[uú]meros|numbers|participaci[oó]n|participation|respuestas|responses|q\s?\d{2}|compromiso|engagement|baj[oó]|subi[oó]|went (up|down)|improved|mejor[oó]|empeor[oó]|[ií]tem m[aá]s bajo|lowest item)\b|how\s+(is|are|was|did|has|have|does)?\s*(the|my|our)\s+team|how\s+(the|my|our)\s+team\s+is\s+doing|how\s+are\s+(we|things|everyone)\s+doing|c[oó]mo\s+(est[aá]|va|le\s+va|le\s+fue|sali[oó]|anda)\s+(a?l|el|mi|nuestro)\s+equipo|c[oó]mo\s+(vamos|estamos|va todo)/i;

export function coachHandoff(message: string): HandoffRoute | null {
  const m = message.trim();
  if (m.length < 4) return null;
  if (EVIDENCE.test(m)) return "evidence";
  if (DATA.test(m)) return "data";
  return null;
}
