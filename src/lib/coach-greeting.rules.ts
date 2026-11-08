export type GreetingLanguage = "en" | "es";
export const GREETING_TIMEOUT_MS = 4000;
export const WELCOME_BACK_MS = 8 * 3600000;

export function managerFirstName(fullName?: string | null) {
  const name = fullName?.trim() ?? "";
  if (!name || /\d|@|\(|\)|\b(manager|store|user|test|demo|admin|developer|employee|unknown)\b/i.test(name)) return null;
  return name.split(/\s+/)[0] ?? null;
}
export function greetingLanguage(text: string | null, browserLanguage = "en"): GreetingLanguage {
  if (!text) return browserLanguage.toLowerCase().startsWith("es") ? "es" : "en";
  if (/\b(english|ingl[eé]s)\b/i.test(text)) return "en";
  if (/\b(spanish|espa[nñ]ol|hola|ayuda|quiero|equipo|c[oó]mo|qu[eé]|para|preparar|gracias|conversaci[oó]n)\b/i.test(text) || /[¿¡]/.test(text)) return "es";
  return "en";
}
export function greetingOpening(text: string) {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z\s]/g, "").trim().split(/\s+/).slice(0, 3).join(" ");
}
export function greetingIsFresh(text: string, recent: string[]) {
  const structure = (value: string) => {
    const normalized = greetingOpening(value);
    const families = [/^(hi|hello|hola)\b/, /^(good to|nice to|great to|que gusto|un gusto)\b/, /^(lets|let s|vamos|retomemos)\b/, /^(im|i m|soy)\b/];
    const family = families.findIndex(pattern => pattern.test(normalized));
    return family >= 0 ? `family:${family}` : normalized;
  };
  return !recent.slice(0, 5).some(old => old.trim() === text.trim() || structure(old) === structure(text));
}
export function greetingTurnCount(turn: number, kind: "greeting" | "manager") { return kind === "greeting" ? turn : turn + 1; }
export function welcomeBackDue(lastAt: string | null, now = Date.now()) { return !!lastAt && now - Date.parse(lastAt) > WELCOME_BACK_MS; }

const pools = {
  en: [
    "Hi{manager}, I'm {coach}, your AI coach. What's on your mind today?",
    "Good to see you{manager}. I'm {coach}; where would you like to start?",
    "Let's take a moment{manager}. I'm {coach}, and I'm here to help—what feels most important right now?",
    "Before we dive in, I'm {coach}. How are you feeling about this conversation?",
    "Ready when you are{manager}. I'm {coach}; what would you like to work through together?",
    "A quick check-in{manager}: I'm {coach}. What's been happening with your team?",
    "We can keep this practical. I'm {coach}; what part would you like help preparing?",
    "Take your time{manager}. I'm {coach}; what would make this conversation easier for you?",
    "Nice to meet you{manager}, I'm {coach}. What would you like to talk about first?",
    "You have my attention{manager}. I'm {coach}; what's the situation you're thinking through?",
    "I'm {coach}, your AI coach. How would you like to approach this conversation?",
    "Whatever's on your mind, we can start there. I'm {coach}; what's your biggest question today?",
  ],
  es: [
    "Hola{manager}, soy {coach}, tu coach de IA. ¿Qué tienes en mente hoy?",
    "Qué gusto verte{manager}. Soy {coach}; ¿por dónde te gustaría empezar?",
    "Vamos con calma{manager}. Soy {coach}; ¿qué es lo más importante para ti ahora?",
    "Antes de empezar, soy {coach}. ¿Cómo te sientes con esta conversación?",
    "Cuando quieras{manager}, soy {coach}. ¿Qué te gustaría trabajar juntos?",
    "Hagamos una pausa{manager}: soy {coach}. ¿Qué está pasando con tu equipo?",
    "Podemos hacerlo sencillo. Soy {coach}; ¿qué parte te gustaría preparar?",
    "Tómate tu tiempo{manager}. Soy {coach}; ¿qué te ayudaría a conversar con más confianza?",
    "Encantado de saludarte{manager}, soy {coach}. ¿De qué te gustaría hablar primero?",
    "Te escucho{manager}. Soy {coach}; ¿qué situación estás tratando de resolver?",
    "Soy {coach}, tu coach de IA. ¿Cómo te gustaría abordar esta conversación?",
    "Empecemos por lo que necesitas. Soy {coach}; ¿cuál es tu mayor duda hoy?",
  ],
};
const backs = {
  en: ["Welcome back{manager}; where would you like to pick up?", "Good to have you back{manager}; what's changed since we last talked?", "Let's reconnect{manager}; what's on your mind now?", "Here we are again{manager}; how has the conversation been going?", "Picking up together{manager}; what would be useful today?", "Nice to see you again{manager}; what would you like to revisit?", "Time for a check-in{manager}; how are things with your team?", "We can continue from here{manager}; what feels most important now?", "Back at it{manager}; what would you like to work through?", "I'm here with you{manager}; what's your next question?", "A fresh moment{manager}; what has happened since we last spoke?", "Glad you returned{manager}; where shall we start today?"],
  es: ["Bienvenido de nuevo{manager}; ¿por dónde te gustaría retomar?", "Qué bueno verte otra vez{manager}; ¿qué cambió desde que hablamos?", "Retomemos con calma{manager}; ¿qué tienes en mente ahora?", "Aquí estamos de nuevo{manager}; ¿cómo va la conversación?", "Sigamos juntos{manager}; ¿qué te sería útil hoy?", "Un gusto verte otra vez{manager}; ¿qué te gustaría revisar?", "Hagamos un repaso{manager}; ¿cómo va tu equipo?", "Podemos continuar desde aquí{manager}; ¿qué importa más ahora?", "Volvemos a ello{manager}; ¿qué te gustaría trabajar?", "Estoy aquí contigo{manager}; ¿cuál es tu siguiente duda?", "Un nuevo momento{manager}; ¿qué pasó desde que hablamos?", "Me alegra que volvieras{manager}; ¿por dónde empezamos hoy?"],
};
export function fallbackGreeting(language: GreetingLanguage, name: string, firstName: string | null, recent: string[], welcomeBack = false, random = Math.random()) {
  const choices = (welcomeBack ? backs : pools)[language].map(t => t.replaceAll("{coach}", name).replaceAll("{manager}", firstName ? `, ${firstName}` : ""));
  const available = choices.filter(t => greetingIsFresh(t, recent));
  return available[Math.floor(random * available.length) % available.length] ?? choices[0] ?? "";
}