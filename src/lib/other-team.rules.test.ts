import { describe, expect, it } from "vitest";
import { otherTeamQuestion, conversationIntent } from "./conversation.rules";
import { preRoute } from "./agents.rules";

describe("other teams stay private", () => {
  it("detects questions about other teams or managers", () => {
    for (const m of ["¿Cómo le va a los otros equipos?", "¿Cómo está el equipo de Emily?", "How is Emily's team doing?", "What are other managers doing?"]) expect(otherTeamQuestion(m)).toBe(true);
  });
  it("keeps own-team and company comparisons as normal questions", () => {
    for (const m of ["¿Cómo va mi equipo?", "How do we compare to the company average?", "¿Estamos por encima del promedio de la empresa?"]) expect(otherTeamQuestion(m)).toBe(false);
  });
  it("routes other-team questions to a warm conversational reply, not data", () => {
    expect(preRoute("¿Cómo está el equipo de Emily?", "Manager")?.rule_id).toBe("other_team");
  });
});
describe("everyday questions are conversation", () => {
  it("date, time and weather", () => {
    for (const m of ["¿Qué día es hoy?", "¿Cómo está el clima hoy?", "What's the weather like?", "¿Va a llover?"]) expect(conversationIntent(m)).toBe("small_talk");
  });
});

import { unquoteReply } from "./conversation.rules";
describe("unquoteReply", () => {
  it("strips wrapping quotes only", () => {
    expect(unquoteReply('"Hoy es martes."')).toBe("Hoy es martes.");
    expect(unquoteReply('Dijo "hola" y siguió.')).toBe('Dijo "hola" y siguió.');
  });
});

import { smallTalkAnswer } from "./conversation.rules";
describe("smallTalkAnswer", () => {
  const now = { plain_date: "1 de diciembre de 2026", weekday: "martes", time_12h: "2:11 PM" };
  it("answers time, date and weather for any team", () => {
    expect(smallTalkAnswer("¿Qué hora es?", now, null, "es")).toContain("Son las 2:11 PM");
    expect(smallTalkAnswer("¿Qué día es hoy?", now, null, "es")).toContain("Hoy es martes 1 de diciembre de 2026");
    expect(smallTalkAnswer("¿Y el clima?", now, { place: "Baltimore, MD", now_f: 50, high_f: 52, low_f: 40, sky: "despejado" }, "es")).toContain("En Baltimore, MD está despejado, con 50°F");
    expect(smallTalkAnswer("How's the weather?", now, null, "en")).toContain("can't see the weather");
  });
  it("ignores normal questions", () => { expect(smallTalkAnswer("¿Cómo está mi equipo?", now, null, "es")).toBeNull(); });
});
