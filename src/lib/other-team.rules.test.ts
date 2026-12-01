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
