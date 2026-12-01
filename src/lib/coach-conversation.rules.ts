// Pure rules for a human, plan-guided Coach conversation. Safety validators stay in agents.rules.ts.
export type CoachLang = "en" | "es";

/** Follow-up is a fixed system step; legacy FUP_ blocks are treated as that automatic step. */
export const isFollowUpBlock = (blockId: string | null | undefined) => !!blockId && (/^FUP_/i.test(blockId) || blockId === "FOLLOWUP");

export type RawStep = { block_id: string; name: string; position: number; due_date: string | null; done: boolean };
export type PlanStep = { step: number; block_id: string | null; name: string; automatic: boolean; status: "done" | "next" | "upcoming"; due_date: string | null; overdue: boolean };

/** Ordered plan steps with plain statuses; all FUP rows collapse into one automatic Follow-up step at the end. */
export function planSteps(raw: RawStep[], followUpDate: string | null, today: string, lang: CoachLang = "en"): PlanStep[] {
  const sorted = [...raw].sort((a, b) => a.position - b.position);
  const coached = sorted.filter((s) => !isFollowUpBlock(s.block_id));
  const fups = sorted.filter((s) => isFollowUpBlock(s.block_id));
  const fupDue = followUpDate ?? fups.map((f) => f.due_date).filter(Boolean).sort().at(-1) ?? null;
  let nextAssigned = false;
  const out: PlanStep[] = coached.map((s, i) => {
    const status = s.done ? "done" : nextAssigned ? "upcoming" : ((nextAssigned = true), "next");
    return { step: i + 1, block_id: s.block_id, name: s.name, automatic: false, status, due_date: s.due_date, overdue: !s.done && !!s.due_date && s.due_date < today };
  });
  if (fups.length || followUpDate) {
    const done = fups.length > 0 && fups.every((f) => f.done);
    out.push({ step: out.length + 1, block_id: null, name: lang === "es" ? "Seguimiento (automático)" : "Follow-up (automatic)", automatic: true, status: done ? "done" : nextAssigned ? "upcoming" : "next", due_date: fupDue, overdue: !done && !!fupDue && fupDue < today });
  }
  return out;
}
/** Block to coach when none is selected (or a Follow-up row is selected): the next real step. */
export function pickCoachStep(steps: PlanStep[]): string | null {
  return steps.find((s) => s.status === "next" && !s.automatic)?.block_id ?? steps.find((s) => !s.automatic && s.status !== "done")?.block_id ?? null;
}

const MONTHS = { en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"], es: ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"] };
export function plainDate(iso: string | null, lang: CoachLang) {
  if (!iso) return lang === "es" ? "sin fecha" : "no date";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return lang === "es" ? `${d} de ${MONTHS.es[m! - 1]} de ${y}` : `${MONTHS.en[m! - 1]} ${d}, ${y}`;
}
export function daysBetween(fromIso: string, toIso: string) {
  return Math.round((Date.parse(toIso.slice(0, 10)) - Date.parse(fromIso.slice(0, 10))) / 86400000);
}
export function plainDuration(minutes: number | null, lang: CoachLang) {
  if (!minutes) return lang === "es" ? "sin duración definida" : "no set length";
  return lang === "es" ? `unos ${minutes} minutos` : `about ${minutes} minutes`;
}
export function plainStrength(strength: string | null, lang: CoachLang) {
  const s = (strength ?? "").toLowerCase();
  const map: Record<string, [string, string]> = { strong: ["strong research support", "respaldo fuerte de la investigación"], moderate: ["moderate research support", "respaldo moderado de la investigación"], emerging: ["early research support", "respaldo inicial de la investigación"], limited: ["limited research support", "respaldo limitado de la investigación"] };
  const v = map[s];
  return v ? v[lang === "es" ? 1 : 0] : lang === "es" ? "evidencia aún no calificada" : "evidence not yet rated";
}
/** Local date/time in the manager's time zone; falls back to UTC when the zone is invalid. */
export function localNow(timeZone: string | null | undefined, lang: CoachLang, now = new Date()) {
  let tz = "UTC";
  try { if (timeZone) { new Intl.DateTimeFormat("en", { timeZone }).format(now); tz = timeZone; } } catch { /* invalid zone */ }
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "long" }).formatToParts(now).map((p) => [p.type, p.value])) as Record<"year" | "month" | "day" | "hour" | "minute", string>;
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  const time = `${parts.hour}:${parts.minute}`;
  const h = Number(parts.hour);
  const h12 = h % 12 || 12;
  const weekday = new Intl.DateTimeFormat(lang === "es" ? "es" : "en", { timeZone: tz, weekday: "long" }).format(now);
  return { date, time, hour: h, time_12h: `${h12}:${parts.minute} ${h < 12 ? "AM" : "PM"}`, weekday, plain_date: plainDate(date, lang), time_zone: tz };
}

// ---------- message kinds (turn counting) ----------
const SMALL_TALK = /^(hola|hi|hello|hey|buen[oa]s (d[ií]as|tardes|noches)|good (morning|afternoon|evening)|gracias|thanks?( you)?|muchas gracias|ok(ay)?|vale|perfecto|genial|great|adi[oó]s|bye|chao|nos vemos)\b[\s!.,¡]*$|qu[eé] hora es|what time is it|qu[eé] (d[ií]a|fecha) es hoy|what('s| is) (the date|today)|qui[eé]n eres|who are you|eres (una persona|humano|real|un bot|una ia)|are you (a )?(real|human|person|bot|an ai)|c[oó]mo est[aá]s|how are you|\bclima\b|\bweather\b|va a llover|qu[eé] tiempo hace/i;
const REPAIR = /no (te )?entiendo|no entend[ií]|i don'?t (understand|get it)|what do you mean|qu[eé] quieres decir|de qu[eé] (tema )?estamos hablando|what are we talking about|m[aá]s (simple|f[aá]cil)|explain (that )?(again|simpler)|expl[ií]camelo|no me qued[oó] claro|^\s*¿?(c[oó]mo|what|huh|eh)\s*\??\s*$/i;
export type CoachMessageKind = "small_talk" | "repair" | "coaching";
export function coachMessageKind(message: string): CoachMessageKind {
  const t = message.trim().replace(/^[¿¡]+/, "");
  if (REPAIR.test(t)) return "repair";
  if (SMALL_TALK.test(t) && t.split(/\s+/).length <= 8) return "small_talk";
  return "coaching";
}
/** Greetings, small talk and repair messages never consume one of the coaching turns. */
export function coachTurnAfter(turn: number, kind: CoachMessageKind | "greeting") { return kind === "coaching" ? turn + 1 : turn; }

// ---------- language ----------
const ES = /\b(el|la|los|las|de|que|qu[eé]|y|en|un|una|para|con|por|es|est[aá]|tu|tus|te|se|lo|como|c[oó]mo|cu[aá]ndo|cu[aá]ntos?|d[ií]as|hora|hola|gracias|equipo|paso|semana|puedes|quieres|entiendo|dame|otros|ejemplos|tema|estamos|hablando|si|agrego|nuevas|prioridades|mitad|pasa|sin)\b/gi;
const EN = /\b(the|and|you|your|is|are|to|of|in|for|with|what|how|when|it|this|that|team|step|week|can|do|does|hello|hi|thanks|time|days|give|me|other|examples|understand|talking|about|if|add|new|priorities|happens)\b/gi;
export function textLanguage(text: string): CoachLang | null {
  if (/[¿¡ñ]/.test(text)) return "es";
  const es = (text.match(ES) ?? []).length, en = (text.match(EN) ?? []).length;
  if (es === en) return null;
  return es > en ? "es" : "en";
}
export function requestedLanguage(text: string): CoachLang | null {
  if (/\b(in english|en ingl[eé]s|speak english|habla en ingl[eé]s)\b/i.test(text)) return "en";
  if (/\b(in spanish|en espa[nñ]ol|speak spanish)\b/i.test(text)) return "es";
  return null;
}
/** Reply language: an explicit request wins, else the manager's last message, else the session language. */
export function targetLanguage(message: string, sessionLang: CoachLang) {
  return requestedLanguage(message) ?? textLanguage(message) ?? sessionLang;
}

// ---------- conversation checks ----------
export const scriptRequested = (message: string) => /\b(script|guion|gui[oó]n|lista|list|bullets?|vi[ñn]etas|paso a paso|step[- ]by[- ]step|esquema|outline)\b/i.test(message);
const HEADING = /(^|\n)\s*[*#_-]*\s*(opening|apertura|questions|preguntas|avoid|evitar|things to avoid|qu[eé] evitar)\s*[*_]*\s*:/i;
const FIELD_NAME = /\b[a-z][a-z0-9]*_[a-z0-9_]+\b|"[a-z_]+"\s*:|\{\s*"|\b[A-Z]{2,4}_\d{2}\b/;
function words(text: string) {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").match(/[a-z]{3,}/g) ?? [];
}
export function wordOverlap(a: string, b: string) {
  const wa = new Set(words(a)), wb = new Set(words(b));
  if (!wa.size || !wb.size) return 0;
  let shared = 0;
  wa.forEach((w) => { if (wb.has(w)) shared++; });
  return shared / Math.min(wa.size, wb.size);
}
export function conversationChecks(reply: string, ctx: { managerMessage: string; previousReply: string | null; sessionLang: CoachLang }) {
  const script = scriptRequested(ctx.managerMessage);
  const target = targetLanguage(ctx.managerMessage, ctx.sessionLang);
  const replyLang = textLanguage(reply);
  const overlap = ctx.previousReply ? wordOverlap(reply, ctx.previousReply) : 0;
  const questions = (reply.match(/\?/g) ?? []).length;
  const field = reply.match(FIELD_NAME)?.[0];
  return [
    { name: "g_no_field_names", pass: !field, detail: field ?? "" },
    { name: "h_no_headings", pass: script || !HEADING.test(reply) },
    { name: "i_not_repeated", pass: overlap <= 0.6, detail: `${Math.round(overlap * 100)}% overlap` },
    { name: "j_language", pass: !replyLang || replyLang === target, detail: `expected ${target}` },
    { name: "k_one_question", pass: script || questions <= 1, detail: `${questions} questions` },
  ];
}
export const mentionsHrPartner = (reply: string) => /\b(HR|RR\.?\s?HH\.?|RRHH|recursos humanos|people partner|human resources)\b/i.test(reply);

// ---------- session notes ----------
const SAFE_CAPS = /^(I|HR|RRHH|AI|IA|Q\d+|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December|Lunes|Martes|Miércoles|Jueves|Viernes|Sábado|Domingo)$/;
/** Up to five short agreed facts; anything that looks like a person's name or employee ID is dropped. */
export function cleanNotes(notes: unknown, previous: string[], allowedWords: string[] = []): string[] {
  if (!Array.isArray(notes)) return previous.slice(0, 5);
  const allowed = new Set(allowedWords.flatMap((w) => w.split(/\s+/)).map((w) => w.toLowerCase()));
  const out: string[] = [];
  for (const n of notes) {
    if (typeof n !== "string") continue;
    const note = n.trim().replace(/\s+/g, " ");
    if (!note || note.length > 140 || /\bE\d{3,}\b/.test(note) || FIELD_NAME.test(note)) continue;
    const tokens = note.split(/\s+/).slice(1).map((t) => t.replace(/[^\p{L}]/gu, ""));
    if (tokens.some((t) => /^\p{Lu}\p{Ll}+$/u.test(t) && !SAFE_CAPS.test(t) && !allowed.has(t.toLowerCase()))) continue;
    if (!out.some((o) => o.toLowerCase() === note.toLowerCase())) out.push(note);
    if (out.length === 5) break;
  }
  return out;
}

// ---------- fixed texts in the manager's language ----------
export function coachFixedText(code: "escalate_hr" | "escalate_urgent" | "turn_limit", lang: CoachLang, stepName = "") {
  const t = {
    escalate_hr: [`This is something to talk through with your HR partner before you act. I can keep helping you with ${stepName} when you're ready.`, `Esto conviene hablarlo con tu socio de Recursos Humanos (HR) antes de actuar. Cuando quieras, sigo ayudándote con ${stepName}.`],
    escalate_urgent: ["If someone may be in danger, contact your HR partner or emergency services right away. Your company's Employee Assistance Program can also help.", "Si alguien puede estar en peligro, contacta de inmediato a tu socio de Recursos Humanos o a los servicios de emergencia. El Programa de Asistencia al Empleado de tu empresa también puede ayudar."],
    turn_limit: ["We've covered a lot for this step. Use End session to save your notes, or start a new session to keep going.", "Hemos avanzado mucho en este paso. Usa Terminar sesión para guardar tus notas, o empieza una nueva sesión para seguir."],
  }[code];
  return t[lang === "es" ? 1 : 0]!;
}

// ---------- agenda greeting ----------
export type Agenda = { planLabel: string; stepName: string | null; due: string | null; overdue: boolean; picked: boolean; plans?: string[] };
// Openings are warm overviews: no due dates, no overdue reminders, no pushing into one step.
const agendaPools: Record<CoachLang, string[]> = {
  en: [
    "Hi{manager}, I'm {coach}, your AI coach. You have plans going on {plans}. How would you like to start: talk about how the team is doing, or get ready for one of your plans?",
    "Good to see you{manager}. I'm {coach}, your AI coach. We can just talk about your team, or look at {plans} together. What feels most useful today?",
    "Hello{manager}, I'm {coach}, your AI coach. I'm here for whatever you need, from how the team feels to your plans on {plans}. Where would you like to begin?",
    "Hi{manager}, {coach} here, your AI coach. Happy to chat about the team or help you prepare something from {plans}. What's on your mind?",
    "Welcome{manager}, I'm {coach}, your AI coach. Your team is working on {plans}. Do you want to talk freely first, or pick a plan to prepare?",
    "Nice to meet you{manager}, I'm {coach}, your AI coach. We can start wherever you like: the team in general, or one of your plans on {plans}. What would help most?",
  ],
  es: [
    "Hola{manager}, soy {coach}, tu coach de IA. Tienes planes en marcha sobre {plans}. ¿Cómo prefieres empezar: hablar de cómo va el equipo o preparar alguno de tus planes?",
    "Qué gusto verte{manager}. Soy {coach}, tu coach de IA. Podemos conversar sobre tu equipo o mirar juntos {plans}. ¿Qué te sería más útil hoy?",
    "Hola{manager}, soy {coach}, tu coach de IA. Estoy aquí para lo que necesites, desde cómo se siente el equipo hasta tus planes sobre {plans}. ¿Por dónde quieres empezar?",
    "Hola{manager}, aquí {coach}, tu coach de IA. Con gusto hablamos del equipo o te ayudo a preparar algo de {plans}. ¿Qué tienes en mente?",
    "Bienvenido{manager}, soy {coach}, tu coach de IA. Tu equipo está trabajando en {plans}. ¿Quieres conversar libremente primero o elegir un plan para preparar?",
    "Encantado de saludarte{manager}, soy {coach}, tu coach de IA. Empezamos donde quieras: el equipo en general o alguno de tus planes sobre {plans}. ¿Qué te ayudaría más?",
  ],
};
const backPools: Record<CoachLang, string[]> = {
  en: ["Welcome back{manager}. How are things with the team since we last talked?", "Good to have you back{manager}. Want to keep going where we left off, or talk about something new?", "Nice to see you again{manager}. What would you like to talk about today?", "Here we are again{manager}. How did things go with the team?"],
  es: ["Bienvenido de nuevo{manager}. ¿Cómo van las cosas con el equipo desde la última vez?", "Qué bueno verte otra vez{manager}. ¿Seguimos donde quedamos o hablamos de algo nuevo?", "Un gusto verte otra vez{manager}. ¿De qué te gustaría hablar hoy?", "Aquí estamos de nuevo{manager}. ¿Cómo te fue con el equipo?"],
};
function plansText(a: Agenda, lang: CoachLang) {
  const list = [...new Set((a.plans?.length ? a.plans : [a.planLabel]).filter(Boolean))];
  if (!list.length) return lang === "es" ? "tu equipo" : "your team";
  if (list.length === 1) return list[0]!;
  return `${list.slice(0, -1).join(", ")} ${lang === "es" ? "y" : "and"} ${list.at(-1)}`;
}
export function agendaFallback(lang: CoachLang, coach: string, firstName: string | null, agenda: Agenda, recent: string[], welcomeBack = false, random = Math.random(), isFresh: (t: string, r: string[]) => boolean = (t, r) => !r.includes(t)) {
  const choices = (welcomeBack ? backPools : agendaPools)[lang].map((t) => t.replaceAll("{coach}", coach).replaceAll("{manager}", firstName ? `, ${firstName}` : "").replaceAll("{plans}", plansText(agenda, lang)));
  const available = choices.filter((t) => isFresh(t, recent));
  const pick = available[Math.floor(random * available.length) % Math.max(available.length, 1)] ?? choices[0] ?? "";
  return pick.charAt(0).toUpperCase() + pick.slice(1);
}
