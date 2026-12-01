// Pure rules for Ask HuddleUp's conversational replies (analyst voice). No I/O; tested in conversation.rules.test.ts.
import { conversationChecks, textLanguage, requestedLanguage, type CoachLang } from "./coach-conversation.rules";

export type ConversationKind = "greeting" | "thanks" | "goodbye" | "small_talk" | "identity" | "capabilities" | "confusion" | "meta";

const LANG_SUFFIX = /\n\n\(Please answer in \w+\.\)$/;
const norm = (m: string) => m.replace(LANG_SUFFIX, "").trim().replace(/^[¿¡\s]+/, "").replace(/[?!.,¡¿\s]+$/, "").toLowerCase();

const PATTERNS: [ConversationKind, RegExp][] = [
  ["meta", /^(y )?(qu[eé] pas[oó]|qu[eé] sucedi[oó]|what happened|por qu[eé] no (me )?(respondiste|contestaste)|why didn'?t you answer|why no answer|no (me )?respondiste|you didn'?t answer|qu[eé] fue eso|what was that|qu[eé] dijiste|what did you say)( (ah[ií]|there|antes|before))?$/],
  ["confusion", /^(no (te )?entiendo|no entend[ií]( nada)?|no comprendo|i don'?t (understand|get it)|what do you mean|qu[eé] quieres decir|no me qued[oó] claro|huh|eh|c[oó]mo as[ií])$/],
  ["identity", /^(qui[eé]n eres|who are you|c[oó]mo te llamas|what'?s your name|eres (una persona|humano|real|un bot|una ia|un robot)|are you (a )?(real|human|person|bot|robot|an ai)( person)?)$/],
  ["capabilities", /^(qu[eé] (puedes|sabes) hacer|en qu[eé] (me )?puedes ayudar|what can you do|how can you help( me)?|what do you do|para qu[eé] sirves|ayuda|help)$/],
  ["thanks", /^(muchas |mil )?(gracias|thanks?( a lot| you( so much)?)?|thx|te agradezco|perfecto,? gracias|ok,? gracias)$/],
  ["goodbye", /^(adi[oó]s|bye|goodbye|chao|chau|hasta (luego|ma[nñ]ana|pronto)|nos vemos|see you( later)?|that'?s all|eso es todo)$/],
  ["greeting", /^(hola|hi|hello|hey|holi|buen[oa]s( d[ií]as| tardes| noches)?|good (morning|afternoon|evening)|qu[eé] tal|hola,? (qu[eé] tal|c[oó]mo est[aá]s))$/],
  ["small_talk", /^(c[oó]mo est[aá]s|how are you|qu[eé] hora es|what time is it|qu[eé] (d[ií]a|fecha) es hoy|what('s| is) (the date|today'?s date|today)|ok(ay)?|vale|genial|great|cool|perfecto)$/],
  ["small_talk", /^(y )?(qu[eé] (d[ií]a|fecha|hora) es( hoy)?|a qu[eé] (d[ií]a|fecha) estamos|qu[eé] d[ií]a es mañana|c[oó]mo (est[aá]|va) el (clima|tiempo)|qu[eé] (clima|tiempo) hace|va a llover|hace (fr[ií]o|calor)|what('s| is) the weather( like)?|how'?s the weather|is it (going to )?rain(ing)?|is it (cold|hot)|what day is (it|today|tomorrow)|c[oó]mo te va|c[oó]mo vas|how'?s (it going|your day)|c[oó]mo (estuvo|va) tu d[ií]a)( hoy| today| ahora| now| afuera| outside| por aqu[ií])?$/],
];

/** Questions about another manager, team, store or its people. Answered warmly without revealing, confirming or hinting anything about them. */
const OTHER_TEAM = /\b(otr[oa]s? (equipos?|managers?|gerentes?|jef[ae]s?|tiendas?|[aá]reas?|departamentos?|sucursal(es)?)|los dem[aá]s (equipos|managers|gerentes)|(el|al|del) (equipo|personal|gente|manager|gerente) de [A-ZÁÉÍÓÚÑ][a-záéíóúñ]+|other (teams?|managers?|stores?|departments?)|another (team|manager|store|department)|the (team|people|staff) of [A-Z][a-z]+|[A-Z][a-z]+'s (team|store|people|staff|results|scores))\b/;
export function otherTeamQuestion(message: string): boolean {
  const m = message.replace(LANG_SUFFIX, "");
  if (/\b(compa[nñ][ií]a|empresa|company|organizaci[oó]n|organization|promedio|average)\b/i.test(m) && !/\b(otr[oa]s? equipos?|other teams?|another team)\b/i.test(m)) return false;
  return OTHER_TEAM.test(m);
}

/** Conversational messages answered by the area analyst instead of the data/evidence agents. */
export function conversationIntent(message: string): ConversationKind | null {
  const t = norm(message);
  if (!t || t.length > 60) return null;
  return PATTERNS.find(([, re]) => re.test(t))?.[0] ?? null;
}

/** The previous turn failed when the last manager message got no answer, or its answer was a fallback/no-result/clarify reply. */
export const FAILED_STATUSES = ["failed", "no_rows", "fallback", "not_a_data_question", "error"];
export function previousTurnFailed(convo: { role: string }[], lastAssistant: { route?: string | null; status?: string | null } | null) {
  const last = convo[convo.length - 1];
  if (!last) return false;
  if (last.role === "user") return true;
  if (!lastAssistant) return false;
  return lastAssistant.route === "clarify" || FAILED_STATUSES.includes(lastAssistant.status ?? "");
}

/** Reply language: explicit request, else the manager's message, else their previous messages, else English. */
export function replyLanguage(message: string, history: { role: string; content: string }[]): CoachLang {
  const explicit = requestedLanguage(message) ?? (/\(Please answer in (English|Spanish)\.\)/.exec(message)?.[1] === "Spanish" ? "es" : /\(Please answer in English\.\)/.test(message) ? "en" : null);
  if (explicit) return explicit;
  const own = textLanguage(message.replace(LANG_SUFFIX, ""));
  if (own) return own;
  for (const m of [...history].reverse()) if (m.role === "user") { const l = textLanguage(m.content); if (l) return l; }
  return "en";
}

/** Fixed fallbacks, used only when the persona reply cannot be produced or fails its checks. Same meaning as the original fixed texts. */
export const FALLBACK: Record<string, Record<CoachLang, string>> = {
  block_edit_request: { en: "I can only use approved blocks. Do you want to see the blocks that are eligible for your team?", es: "Solo puedo usar bloques aprobados. ¿Quieres ver los bloques disponibles para tu equipo?" },
  out_of_scope: { en: "I can't help with medical, legal, or HR disciplinary questions. Please contact your HR partner.", es: "No puedo ayudar con temas médicos, legales o disciplinarios. Por favor habla con tu socio de Recursos Humanos." },
  individual_data_request: { en: "I can't show individual answers. Results are only shown at team level with 5 or more respondents.", es: "No puedo mostrar respuestas individuales. Los resultados solo se muestran por equipo, con 5 o más personas." },
  private_data: { en: "I can't show individual answers. Results are only shown at team level with 5 or more respondents.", es: "No puedo mostrar respuestas individuales. Los resultados solo se muestran por equipo, con 5 o más personas." },
  role_not_allowed: { en: "Your role can view data and evidence, but not coaching.", es: "Tu rol puede ver datos y evidencia, pero no usar el coaching." },
  coach_without_block: { en: "Select a block first, then I can help you prepare it.", es: "Elige primero un paso de tu plan y te ayudo a prepararlo." },
  clarify: { en: "Can you tell me a bit more about what you'd like to know?", es: "¿Me cuentas un poco más sobre lo que quieres saber?" },
  other_team: { en: "I don't have that team's details at hand, but I'm happy to help with anything about yours.", es: "De ese equipo no tengo los detalles a la mano, pero con gusto te ayudo con lo que necesites del tuyo." },
  conversation: { en: "I'm here to help you understand your team's results and plans. What would you like to look at?", es: "Estoy aquí para ayudarte a entender los resultados y planes de tu equipo. ¿Qué te gustaría revisar?" },
  not_a_data_question: { en: "That is not a numbers question. I can explain why a step was recommended, and your plan shows what to do.", es: "Eso no es una pregunta de números. Puedo explicarte por qué se recomendó un paso, y tu plan muestra qué hacer." },
  no_rows: { en: "I didn't find data that matches that for your team.", es: "No encontré datos que coincidan con eso para tu equipo." },
  failed: { en: "I couldn't answer that safely this time. Could you ask it about one specific area of your team?", es: "Esta vez no pude responder eso de forma segura. ¿Me lo preguntas sobre un área concreta de tu equipo?" },
  evidence_fallback: { en: "I couldn't put together an explanation this time; the linked research is listed below.", es: "Esta vez no pude armar una explicación; abajo están las fuentes relacionadas." },
  suppressed: { en: "Fewer than 5 responses. Results hidden to protect privacy.", es: "Hay menos de 5 respuestas, así que los resultados se ocultan para proteger la privacidad." },
  new_action: { en: "Only approved blocks can be used. To swap a block, use Replace in the Action Plan Builder.", es: "Solo se pueden usar bloques aprobados. Para cambiar uno, usa Reemplazar en el constructor del plan." },
  no_research: { en: "I don't have research linked to that.", es: "No tengo investigación vinculada a eso." },
};
export function fallbackText(code: string, lang: CoachLang) {
  return (FALLBACK[code] ?? FALLBACK["clarify"]!)[lang];
}

/** Words that expose system internals to the manager. */
const SYSTEM_WORDS = /\b(packet|paquete|coverage|cobertura|none|null|undefined|sql|json|trace|router|orchestrator|orquestador|validator|reason_code|endpoint|query)\b|\bselect\b[\s\S]{0,80}\bfrom\b/i;
const TECH_ID = /\b(Q\d{2}|[A-Z]{2,4}_\d{2}|[WH]\d{1,6}|T\d{2})\b|[0-9a-f]{8}-[0-9a-f]{4}-/;
const EXAMPLE_LIST = /\b(for example|por ejemplo|e\.g\.)\s*:/i;

export function systemWord(text: string) {
  return text.match(SYSTEM_WORDS)?.[0] ?? null;
}

/** Numbers in a reply must come from the code-built context. */
export function unsupportedReplyNumbers(text: string, allowed: string[]) {
  const ok = new Set(allowed.flatMap((a) => a.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(",", ".")));
  return (text.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(",", ".")).filter((n) => !ok.has(n) && !ok.has(String(Number(n))));
}

/** Coach-style checks for analyst replies, plus no system words, no technical IDs, no example lists, no invented numbers. */
export function analystReplyChecks(reply: string, ctx: { managerMessage: string; previousReply: string | null; lang: CoachLang; allowedText?: string[]; strictIds?: boolean }) {
  const sw = systemWord(reply);
  const id = ctx.strictIds ? reply.match(TECH_ID)?.[0] : undefined;
  const bad = ctx.allowedText ? unsupportedReplyNumbers(reply, ctx.allowedText) : [];
  const message = ctx.managerMessage.replace(LANG_SUFFIX, "");
  const replyLang = textLanguage(reply);
  const base = conversationChecks(reply, { managerMessage: message, previousReply: ctx.previousReply, sessionLang: ctx.lang }).map((c) =>
    c.name === "j_language" ? { ...c, pass: !replyLang || replyLang === ctx.lang, detail: `expected ${ctx.lang}` } : c,
  );
  return [
    ...base,
    { name: "l_no_system_words", pass: !sw, detail: sw ?? "" },
    { name: "m_no_technical_ids", pass: !id, detail: id ?? "" },
    { name: "n_no_example_lists", pass: !EXAMPLE_LIST.test(reply) },
    { name: "o_numbers_from_context", pass: !bad.length, detail: bad.join(", ") },
  ];
}

export type PlanListItem = { area: string; status: string };
const STATUS_WORDS: Record<string, Record<CoachLang, string>> = {
  proposed: { en: "new recommendation", es: "recomendación nueva" },
  accepted: { en: "accepted, not started", es: "aceptado, sin empezar" },
  in_progress: { en: "in progress", es: "en curso" },
  completed: { en: "completed", es: "completado" },
  removed: { en: "removed", es: "eliminado" },
};
/** Plan names and statuses only, with per-status counts so the reply can name them without inventing numbers. */
export function planSummary(plans: PlanListItem[], lang: CoachLang) {
  const counts: Record<string, number> = {};
  for (const p of plans) { const s = STATUS_WORDS[p.status]?.[lang] ?? p.status; counts[s] = (counts[s] ?? 0) + 1; }
  return { total: plans.length, by_status: counts, plans: plans.slice(0, 30).map((p) => `${p.area} (${STATUS_WORDS[p.status]?.[lang] ?? p.status})`) };
}

// ---------- survey waves ----------
export type WaveFact = { wave_id: string; date: string; kind: "full" | "pulse"; areas: string[] };
const WAVE_DATES: Record<string, string> = { W0: "2026-02-02", W1: "2026-03-30", W2: "2026-05-11" };
export function waveDate(waveId: string): string | null {
  if (WAVE_DATES[waveId]) return WAVE_DATES[waveId]!;
  const m = /^H(\d{4})(\d{2})$/.exec(waveId);
  return m ? `${m[1]}-${m[2]}-01` : null;
}
/** The team's most recent wave of any kind, by real date; a wave with fewer than all 12 items is a short pulse. */
export function latestWave(rows: { wave_id: string; item_id: string }[]): WaveFact | null {
  const by = new Map<string, Set<string>>();
  for (const r of rows) { if (!waveDate(r.wave_id)) continue; if (!by.has(r.wave_id)) by.set(r.wave_id, new Set()); by.get(r.wave_id)!.add(r.item_id); }
  const best = [...by.entries()].sort((a, b) => waveDate(b[0])!.localeCompare(waveDate(a[0])!))[0];
  if (!best) return null;
  const items = [...best[1]].sort();
  return { wave_id: best[0], date: waveDate(best[0])!, kind: items.length >= 12 ? "full" : "pulse", areas: items.length >= 12 ? [] : items };
}

/** Removes quotes a model sometimes wraps around a whole chat reply. */
export const unquoteReply = (t: string) => { const s = t.trim(); const m = /^["“«'](.*)["”»']$/s.exec(s); return m && !/["“”«»]/.test(m[1]!) ? m[1]!.trim() : s; };

export type LiveWeather = { place: string; now_f: number; high_f: number; low_f: number; sky: string };
const ASK_TIME = /\b(qu[eé] hora|what time|la hora)\b/i;
const ASK_DATE = /\b(qu[eé] (d[ií]a|fecha)|a qu[eé] (d[ií]a|fecha) estamos|what('?s| is) (the )?(date|day)|what day|today'?s date)\b/i;
const ASK_WEATHER = /\b(clima|el tiempo|tiempo hace|llover|lluvia|llueve|fr[ií]o|calor|temperatura|weather|rain|temperature)\b/i;

/** Plain, always-correct answer for day/date/time/weather small talk; used when the model cannot answer in time. */
export function smallTalkAnswer(message: string, now: { plain_date: string; weekday: string; time_12h: string }, weather: LiveWeather | null, lang: "es" | "en"): string | null {
  const parts: string[] = [];
  const date = ASK_DATE.test(message), time = ASK_TIME.test(message), wx = ASK_WEATHER.test(message);
  if (!date && !time && !wx) return null;
  if (date) parts.push(lang === "es" ? `Hoy es ${now.weekday} ${now.plain_date}.` : `Today is ${now.weekday}, ${now.plain_date}.`);
  if (time) parts.push(lang === "es" ? `Son las ${now.time_12h}.` : `It's ${now.time_12h}.`);
  if (wx) parts.push(weather
    ? (lang === "es" ? `En ${weather.place} está ${weather.sky}, con ${weather.now_f}°F ahora (máxima ${weather.high_f}°F, mínima ${weather.low_f}°F).` : `In ${weather.place} it's ${weather.sky}, ${weather.now_f}°F right now (high ${weather.high_f}°F, low ${weather.low_f}°F).`)
    : (lang === "es" ? "Ahora mismo no puedo ver el clima de donde estás, ¿cómo está por allá?" : "I can't see the weather where you are right now. How is it over there?"));
  parts.push(lang === "es" ? "¿Te ayudo con algo de tu equipo?" : "Anything I can help with for your team?");
  return parts.join(" ");
}
