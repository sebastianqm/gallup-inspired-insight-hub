/** Decides when the Coach brings the Ask HuddleUp analyst into the conversation. Pure and tested. */
export type HandoffRoute = "data" | "evidence";

const EVIDENCE = /\b(evidencia|evidence|research|investigaci[oó]n|estudios?|studies|por qu[eé] funciona|why (does|would) (it|this) work|qu[eé] dice la ciencia)\b/i;
const DATA = /\b(puntaje|puntajes|score|scores|encuesta|encuestas|survey|surveys|pulso|pulse|resultados?|results?|tendencia|trend|datos|data|n[uú]meros|numbers|participaci[oó]n|participation|respuestas|responses|q\s?0?\d{1,2}|performance|performing|desempe[ñn]o|rendimiento|metrics|m[eé]tricas|kpis?|compromiso|engagement|baj[oó]|subi[oó]|went (up|down)|improved|mejor[oó]|empeor[oó]|[ií]tem m[aá]s bajo|lowest item)\b|how\s+(is|are|was|did|has|have|does)?\s*(the|my|our)\s+team|how\s+(the|my|our)\s+team\s+is\s+doing|how\s+are\s+(we|things|everyone)\s+doing|c[oó]mo\s+(est[aá]|va|le\s+va|le\s+fue|sali[oó]|anda)\s+(a?l|el|mi|nuestro)\s+equipo|\b(about|on|of|sobre|de)\s+(my|our|the|mi|nuestro|el)\s+(team|equipo)\b|c[oó]mo\s+(vamos|estamos|va todo)/i;

const INVITE = /\b(invita|invitar|llama|llamar|trae|sumar|invite|bring|call|ask)\b[^.!?]{0,70}\b(analista|analyst|diego|hannah|kenji|amara|noah|sof[ií]a|omar|priya)\b/i;
const CHECK_IN = /what needs attention|where (are we|is (my|our|the) team).*(weak|struggl)|d[oó]nde estamos m[aá]s flojos|qu[eé].*(necesita|requiere).*atenci[oó]n/i;
const FOLLOW_UP = /^(and|what about|how about|y|[¿]?y)\b.*(recognition|reconocimiento|development|desarrollo|expectations|expectativas|resources|recursos|progress|progreso)/i;

/** The Coach panel remains a conversation even when no pending block exists. */
export const coachPanelRoute = (forceAgent?: string) => forceAgent === "coach" ? "coach" as const : null;

export function coachHandoff(message: string, history: { role: string; content: string }[] = []): HandoffRoute | null {
  const m = message.trim();
  if (m.length < 4) return null;
  if (EVIDENCE.test(m)) return "evidence";
  if (DATA.test(m)) return "data";
  if (INVITE.test(m) || CHECK_IN.test(m)) return "data";
  const previous = [...history].reverse().find(x => x.role === "user");
  if (FOLLOW_UP.test(m) && previous && coachHandoff(previous.content)) return "data";
  return null;
}

/** When the manager only invites the analyst ("Ask Diego"), the analyst answers the last real question instead. */
export function handoffQuestion(message: string, history: { role: string; content: string }[] = []): string {
  const m = message.trim();
  if (!INVITE.test(m) || DATA.test(m) || EVIDENCE.test(m)) return m;
  const prev = [...history].reverse().find(x => x.role === "user" && x.content.trim() !== m && (DATA.test(x.content) || EVIDENCE.test(x.content)));
  return prev ? prev.content : "How is my team doing on the latest survey?";
}
