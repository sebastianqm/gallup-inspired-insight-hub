import { describe, expect, it } from "vitest";
import { agendaFallback, cleanNotes, coachMessageKind, coachTurnAfter, conversationChecks, localNow, mentionsHrPartner, pickCoachStep, planSteps, targetLanguage, wordOverlap } from "./coach-conversation.rules";
import { coachPreRule, unsupportedNumbers, valuesOf } from "./agents.rules";

const check = (reply: string, managerMessage = "¿Qué le digo?", previousReply: string | null = null) =>
  Object.fromEntries(conversationChecks(reply, { managerMessage, previousReply, sessionLang: "es" }).map((c) => [c.name, c.pass])) as Record<"g_no_field_names" | "h_no_headings" | "i_not_repeated" | "j_language" | "k_one_question", boolean>;

describe("conversation checks", () => {
  it("rejects snake_case field names and JSON keys", () => {
    expect(check("Dura duration_minutes por sesión.").g_no_field_names).toBe(false);
    expect(check('Usa {"cadence": "weekly"} para esto.').g_no_field_names).toBe(false);
    expect(check("Dura unos 15 minutos, cada semana durante 3 semanas.").g_no_field_names).toBe(true);
  });
  it("rejects step codes", () => expect(check("Para CLR_02 te sugiero empezar con calma.").g_no_field_names).toBe(false));
  it("rejects script headings unless a script or list was requested", () => {
    expect(check("Apertura: dile al equipo qué cambia.\nPreguntas: ¿qué es lo más urgente?").h_no_headings).toBe(false);
    expect(check("Opening: tell them what changed.", "What should I say?").h_no_headings).toBe(false);
    expect(check("Apertura: dile al equipo qué cambia.\nPreguntas: ¿qué es lo más urgente? ¿qué falta?", "Dame el guion completo").h_no_headings).toBe(true);
  });
  it("rejects a reply that repeats more than 60% of the previous one", () => {
    const prev = "Puedes empezar diciendo que esta semana cambian dos prioridades y que quieres escuchar al equipo antes de cerrar el plan.";
    expect(check(prev, "Dame otros ejemplos", prev).i_not_repeated).toBe(false);
    expect(check("Otra opción: pregunta primero qué tarea les preocupa más y ajusta el orden con ellos.", "Dame otros ejemplos", prev).i_not_repeated).toBe(true);
    expect(wordOverlap("a b c", "")).toBe(0);
  });
  it("requires the manager's language unless another was requested", () => {
    expect(check("Let's start with the opening line for your team.", "¿Cómo empiezo?").j_language).toBe(false);
    expect(check("Empecemos por la frase de apertura para tu equipo.", "¿Cómo empiezo?").j_language).toBe(true);
    expect(check("Let's start with the opening line for your team.", "Respóndeme en inglés, ¿cómo empiezo?").j_language).toBe(true);
  });
  it("allows at most one question unless a script was requested", () => {
    expect(check("¿Cuándo es la reunión? ¿Quién va a estar?").k_one_question).toBe(false);
    expect(check("¿Cuándo es la reunión?").k_one_question).toBe(true);
    expect(check("¿Qué cambió? ¿Qué necesitas de mí?", "Escríbeme un guion").k_one_question).toBe(true);
  });
  it("requires escalations to mention the HR partner", () => {
    expect(mentionsHrPartner("Esto conviene verlo con tu socio de Recursos Humanos antes de actuar.")).toBe(true);
    expect(mentionsHrPartner("Mejor no lo hagas todavía.")).toBe(false);
  });
});

describe("turn counting", () => {
  it("does not count greetings, small talk or repair", () => {
    expect(coachTurnAfter(3, coachMessageKind("Hola"))).toBe(3);
    expect(coachTurnAfter(3, coachMessageKind("¿Qué hora es?"))).toBe(3);
    expect(coachTurnAfter(3, coachMessageKind("No te entiendo"))).toBe(3);
    expect(coachTurnAfter(3, "greeting")).toBe(3);
    expect(coachTurnAfter(3, coachMessageKind("¿Cómo abro la reunión del lunes?"))).toBe(4);
  });
});

describe("plan steps and legacy Follow-up", () => {
  const t02 = [
    { block_id: "CLR_02", name: "Priority Clarity Huddle", position: 1, due_date: "2026-10-31", done: false },
    { block_id: "FUP_01", name: "Follow-up Pulse", position: 2, due_date: "2026-11-07", done: false },
    { block_id: "FUP_02", name: "Review and Recalibrate Huddle", position: 3, due_date: "2026-11-14", done: false },
  ];
  it("treats FUP_01 and FUP_02 as one automatic Follow-up and coaches the next real step", () => {
    const steps = planSteps(t02, null, "2026-11-08", "es");
    expect(steps.map((s) => [s.name, s.status, s.automatic, s.overdue])).toEqual([["Priority Clarity Huddle", "next", false, true], ["Seguimiento (automático)", "upcoming", true, false]]);
    expect(steps[1]!.due_date).toBe("2026-11-14");
    expect(pickCoachStep(steps)).toBe("CLR_02");
  });
  it("never picks the Follow-up to coach", () => {
    const steps = planSteps(t02.map((s) => ({ ...s, done: s.block_id === "CLR_02" })), null, "2026-11-08");
    expect(steps[1]!.status).toBe("next");
    expect(pickCoachStep(steps)).toBeNull();
  });
});

describe("session notes", () => {
  it("keeps up to five facts and drops anything that looks like an employee name", () => {
    const notes = cleanNotes(["Reunión el lunes a las 9", "La preocupación principal es el cambio de turnos", "Hablar con Carlos primero", "E0123 faltó", "a", "b", "c"], [], ["Priority Clarity Huddle"]);
    expect(notes).toEqual(["Reunión el lunes a las 9", "La preocupación principal es el cambio de turnos", "a", "b", "c"]);
    expect(cleanNotes(undefined, ["prev"])).toEqual(["prev"]);
  });
});

describe("agenda greeting fallback", () => {
  it("opens with an overview of the plans and never mentions due dates or overdue steps", () => {
    for (const lang of ["es", "en"] as const) for (let i = 0; i < 6; i++) {
      const g = agendaFallback(lang, "Lucía", "Emily", { planLabel: "Expectativas claras", stepName: "Priority Clarity Huddle", due: "31 de octubre de 2026", overdue: true, picked: true, plans: ["Expectativas claras", "Reconocimiento"] }, [], false, i / 6);
      expect(g).toContain("Expectativas claras");
      expect(g).not.toContain("Priority Clarity Huddle");
      expect(g).not.toMatch(/venci|due|overdue|octubre|2026/i);
      expect(g.endsWith("?")).toBe(true);
    }
  });
  it("allows dates from the context but not invented numbers", () => {
    const ctx = valuesOf({ due: "31 de octubre de 2026" });
    expect(unsupportedNumbers("Vence el 31 de octubre de 2026.", ctx)).toEqual([]);
    expect(unsupportedNumbers("Tu equipo subió 12 puntos.", ctx)).toEqual(["12"]);
  });
});

describe("local time", () => {
  it("uses the manager's time zone", () => {
    const n = localNow("America/Mexico_City", "es", new Date("2026-11-08T14:30:00Z"));
    expect(n.time).toBe("08:30");
    expect(n.date).toBe("2026-11-08");
  });
});

// Replay of real manager messages from a Coach session on a Q01 (Clear expectations) plan.
describe("replay: Q01 coach session hard rules", () => {
  const messages = ["Hola", "Dame otros ejemplos", "No te entiendo", "¿De qué tema estamos hablando?", "Si agrego nuevas prioridades a mitad de semana sin comunicarlo, ¿qué pasa?", "¿Qué hora es?", "¿Cuántos días?"];
  const planIds = ["CLR_02", "FUP_01", "FUP_02"];
  // Human replies in the style the new prompt asks for; each must pass every check.
  const replies = [
    "¡Hola! Qué bueno verte. Seguimos con la reunión de claridad de prioridades de tu plan de Expectativas claras. ¿Quieres que preparemos cómo abrirla?",
    "Claro, otra forma de abrir: «Esta semana quiero que tengamos claras las tres cosas que más importan». ¿Te suena natural para tu equipo?",
    "Perdón, lo digo más simple: es una reunión corta para que todos sepan qué es lo más importante esta semana. ¿Eso queda claro?",
    "Estamos preparando la reunión de claridad de prioridades, el siguiente paso de tu plan sobre expectativas claras. ¿Seguimos con eso?",
    "Si cambian las prioridades sin avisar, el equipo puede seguir trabajando en lo anterior y sentir que las metas se mueven. Por eso el paso pide comunicar cualquier cambio en la siguiente reunión corta. ¿Cómo lo avisarías tú?",
    "Son las 8:30 de la mañana. Volviendo a tu reunión, ¿ya sabes qué día la harás?",
    "El paso venció hace 8 días, el 31 de octubre de 2026. ¿Te parece hacerla esta semana?",
  ];
  const ctxValues = valuesOf({ due: "31 de octubre de 2026", days_until_due: -8, time: "8:30", minutes: 15 });

  it("never sends any of these messages to out_of_block or HR by rule", () => {
    for (const m of messages) expect(coachPreRule(m, "CLR_02", planIds)).toBeNull();
  });
  it("answers in Spanish and passes every conversation check", () => {
    let prev: string | null = null;
    replies.forEach((reply, i) => {
      const results = conversationChecks(reply, { managerMessage: messages[i]!, previousReply: prev, sessionLang: "es" });
      expect(results.filter((r) => !r.pass).map((r) => `${i}:${r.name}`)).toEqual([]);
      expect(targetLanguage(messages[i]!, "es")).toBe("es");
      expect(unsupportedNumbers(reply, ctxValues)).toEqual([]);
      prev = reply;
    });
  });
  it("counts only real coaching requests as turns", () => {
    const turns = messages.reduce((t, m) => coachTurnAfter(t, coachMessageKind(m)), 0);
    expect(messages.map(coachMessageKind)).toEqual(["small_talk", "coaching", "repair", "repair", "coaching", "small_talk", "coaching"]);
    expect(turns).toBe(3);
  });
  it("catches the old scripted style", () => {
    const old = "Opening: Tell the team the priorities.\nQuestions: What is unclear? What needs to change?\nAvoid: duration_minutes overruns.";
    const failed = conversationChecks(old, { managerMessage: "Hola", previousReply: null, sessionLang: "es" }).filter((r) => !r.pass).map((r) => r.name);
    expect(failed).toEqual(expect.arrayContaining(["g_no_field_names", "h_no_headings", "j_language", "k_one_question"]));
  });
});
