import { humanValue } from "./chat-presentation.rules";
import type { WaveFact } from "./conversation.rules";
import { greetingIsFresh, type GreetingLanguage } from "./coach-greeting.rules";

/** Pseudo block key: analyst greetings share the greeting ledger but keep their own last-five history. */
export const ANALYST_GREETING_KEY = "__analyst__";

export type AnalystFacts = { plansInProgress: number | null; latestWave: string | null; wave?: WaveFact | null };

/** Real date of the latest wave, full survey vs short pulse, and the area a pulse covered. */
export function waveSentence(wave: WaveFact, language: GreetingLanguage) {
  const [y, m, d] = wave.date.split("-").map(Number) as [number, number, number];
  const month = MONTHS[language][m - 1];
  const monthly = wave.wave_id.startsWith("H");
  const when = monthly ? (language === "es" ? `de ${month} ${y}` : `from ${month} ${y}`) : language === "es" ? `del ${d} de ${month} de ${y}` : `from ${month} ${d}, ${y}`;
  if (wave.kind === "full") return language === "es" ? `Ya tengo los resultados de la encuesta completa ${when}.` : `I have the results of your full survey ${when}.`;
  const areas = wave.areas.map((a) => humanValue("item_id", a, language).replace(/^Q\d{2} · /, "")).join(language === "es" ? " y " : " and ");
  return language === "es" ? `Ya tengo los resultados del pulso corto ${when}, que midió ${areas.toLowerCase()}.` : `I have the results of your short pulse ${when}, which covered ${areas.toLowerCase()}.`;
}

const MONTHS = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  es: ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"],
};
/** "H202601" → "January 2026"; other wave codes are not shown. */
export function wavePeriod(wave: string | null, language: GreetingLanguage) {
  const m = /^H(\d{4})(\d{2})$/.exec(wave ?? "");
  if (!m) return null;
  const month = MONTHS[language][Number(m[2]) - 1];
  return month ? `${month} ${m[1]}` : null;
}

/** One real fact sentence built only from database values, or null. */
export function factSentence(language: GreetingLanguage, facts: AnalystFacts, pick = Math.random()) {
  const options: string[] = [];
  const n = facts.plansInProgress;
  if (typeof n === "number" && n > 0) options.push(language === "es" ? (n === 1 ? "Tu equipo tiene 1 plan en curso." : `Tu equipo tiene ${n} planes en curso.`) : (n === 1 ? "Your team has 1 plan in progress." : `Your team has ${n} plans in progress.`));
  const period = facts.wave ? null : wavePeriod(facts.latestWave, language);
  if (facts.wave) options.push(waveSentence(facts.wave, language));
  if (period) options.push(language === "es" ? `Ya tengo los resultados de la encuesta de ${period}.` : `I have your survey results from ${period}.`);
  if (!options.length || pick < 0.25) return null;
  return options[Math.floor(pick * options.length) % options.length] ?? null;
}

/** Every number in a greeting must appear in the code-built fact; no invented numbers. */
export function greetingNumbersSupported(text: string, fact: string | null) {
  const allowed = new Set((fact ?? "").match(/\d+/g) ?? []);
  return (text.match(/\d+/g) ?? []).every(n => allowed.has(n));
}

const pools: Record<GreetingLanguage, [string, string][]> = {
  en: [
    ["Hi{manager}, I'm {analyst}, your AI analyst.", "What would you like to know about your team?"],
    ["Good to see you{manager}. I'm {analyst}.", "Where should we start digging today?"],
    ["Let's look at your team together{manager}. I'm {analyst}.", "What's on your mind?"],
    ["Before you ask, I'm {analyst}, an AI analyst.", "Which result would be most useful to see first?"],
    ["Ready when you are{manager}. I'm {analyst}.", "What question about your team should we answer?"],
    ["A quick hello{manager}: I'm {analyst}.", "What have you been wondering about your team lately?"],
    ["We can keep this simple. I'm {analyst}.", "Would you like to check scores, plans or evidence?"],
    ["Take your time{manager}. I'm {analyst}.", "What would help you most right now?"],
    ["Nice to meet you{manager}, I'm {analyst}.", "What should we look at first?"],
    ["You have my attention{manager}. I'm {analyst}.", "What are you trying to understand?"],
    ["I'm {analyst}, your AI analyst for team results.", "How can I help today?"],
    ["Whatever you're curious about, we can start there. I'm {analyst}.", "What's your first question?"],
  ],
  es: [
    ["Hola{manager}, soy {analyst}, tu analista de IA.", "¿Qué te gustaría saber de tu equipo?"],
    ["Qué gusto verte{manager}. Soy {analyst}.", "¿Por dónde empezamos hoy?"],
    ["Miremos juntos a tu equipo{manager}. Soy {analyst}.", "¿Qué tienes en mente?"],
    ["Antes de empezar, soy {analyst}, analista de IA.", "¿Qué resultado te serviría ver primero?"],
    ["Cuando quieras{manager}, soy {analyst}.", "¿Qué pregunta sobre tu equipo resolvemos?"],
    ["Un saludo rápido{manager}: soy {analyst}.", "¿Qué te has estado preguntando sobre tu equipo?"],
    ["Podemos hacerlo sencillo. Soy {analyst}.", "¿Quieres revisar puntajes, planes o evidencia?"],
    ["Tómate tu tiempo{manager}. Soy {analyst}.", "¿Qué te ayudaría más ahora mismo?"],
    ["Encantada de saludarte{manager}, soy {analyst}.", "¿Qué miramos primero?"],
    ["Te escucho{manager}. Soy {analyst}.", "¿Qué estás tratando de entender?"],
    ["Soy {analyst}, tu analista de IA para los resultados del equipo.", "¿En qué te ayudo hoy?"],
    ["Empecemos por lo que te dé curiosidad. Soy {analyst}.", "¿Cuál es tu primera pregunta?"],
  ],
};
const backs: Record<GreetingLanguage, [string, string][]> = {
  en: [["Welcome back{manager}.", "What would you like to look at now?"], ["Good to have you back{manager}.", "What's changed on your side?"], ["Here we are again{manager}.", "Which question should we pick up?"], ["Nice to see you again{manager}.", "What would be useful today?"], ["Back at it{manager}.", "What should we check first?"], ["Glad you returned{manager}.", "Where shall we start?"]],
  es: [["Bienvenido de nuevo{manager}.", "¿Qué quieres revisar ahora?"], ["Qué bueno verte otra vez{manager}.", "¿Qué cambió de tu lado?"], ["Aquí estamos de nuevo{manager}.", "¿Qué pregunta retomamos?"], ["Un gusto verte otra vez{manager}.", "¿Qué te sería útil hoy?"], ["Volvemos a ello{manager}.", "¿Qué revisamos primero?"], ["Me alegra que volvieras{manager}.", "¿Por dónde empezamos?"]],
};

export function analystFallbackGreeting(language: GreetingLanguage, name: string, firstName: string | null, recent: string[], fact: string | null, welcomeBack = false, random = Math.random()) {
  const choices = (welcomeBack ? backs : pools)[language].map(([a, q]) => [a, fact, q].filter(Boolean).join(" ").replaceAll("{analyst}", name).replaceAll("{manager}", firstName ? `, ${firstName}` : ""));
  const available = choices.filter(t => greetingIsFresh(t, recent));
  return available[Math.floor(random * available.length) % available.length] ?? choices[0] ?? "";
}
