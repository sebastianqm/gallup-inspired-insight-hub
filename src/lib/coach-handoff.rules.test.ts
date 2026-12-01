import { describe, expect, it } from "vitest";
import { coachHandoff, coachPanelRoute } from "./coach-handoff.rules";

describe("coachHandoff", () => {
  it("keeps the Coach conversation route without a selected or pending block", () => {
    expect(coachPanelRoute("coach")).toBe("coach");
    expect(coachPanelRoute(undefined)).toBeNull();
    expect(coachPanelRoute("evidence_plan")).toBeNull();
  });
  it("brings the data analyst for team numbers", () => {
    expect(coachHandoff("¿Cómo salió mi equipo en la última encuesta?")).toBe("data");
    expect(coachHandoff("How is my team doing on Q04?")).toBe("data");
    expect(coachHandoff("¿Cuál es el ítem más bajo?")).toBe("data");
    expect(coachHandoff("how the team is doing overall")).toBe("data");
    expect(coachHandoff("¿Cómo va el equipo?")).toBe("data");
    expect(coachHandoff("¿Cómo le hablo a mi equipo sobre reconocimiento?")).toBeNull();
    expect(coachHandoff("Hello, how is the team doing overall?")).toBe("data");
    expect(coachHandoff("How are we doing?")).toBe("data");
    expect(coachHandoff("¿Cómo le fue al equipo?")).toBe("data");
  });
  it("brings the evidence analyst for research", () => {
    expect(coachHandoff("¿Qué evidencia hay de que esto funciona?")).toBe("evidence");
    expect(coachHandoff("Why does this work?")).toBe("evidence");
  });
  it("keeps normal coaching with the Coach alone", () => {
    expect(coachHandoff("Hola")).toBeNull();
    expect(coachHandoff("Ayúdame a preparar la reunión del martes")).toBeNull();
    expect(coachHandoff("What should I say first?")).toBeNull();
  });
  it("invites the analyst by name", () => {
    expect(coachHandoff("Invita a Diego a la conversación")).toBe("data");
    expect(coachHandoff("Can you bring in the analyst?")).toBe("data");
  });
  it("recognizes everyday team check-ins and contextual follow-ups", () => {
    expect(coachHandoff("What needs attention in my team?")).toBe("data");
    expect(coachHandoff("¿Dónde estamos más flojos?")).toBe("data");
    expect(coachHandoff("¿Y reconocimiento?", [{ role: "user", content: "¿Cómo va mi equipo?" }])).toBe("data");
    expect(coachHandoff("What should I say first?", [{ role: "user", content: "How is my team doing?" }])).toBeNull();
  });
});

import { handoffQuestion } from "./coach-handoff.rules";
describe("coach handoff for performance questions", () => {
  it("brings the analyst for team performance and single-digit items", () => {
    expect(coachHandoff("I want know more about my team performance")).toBe("data");
    expect(coachHandoff("Can you tel more about my team performance?")).toBe("data");
    expect(coachHandoff("Can I know more bout the performance about Q4?")).toBe("data");
    expect(coachHandoff("¿Cómo es el desempeño de mi equipo?")).toBe("data");
  });
  it("an invite alone forwards the previous real question", () => {
    const h = [{ role: "user", content: "How did Q4 go?" }, { role: "assistant", content: "..." }];
    expect(handoffQuestion("Ask Diego", h)).toBe("How did Q4 go?");
    expect(handoffQuestion("How did Q4 go?", h)).toBe("How did Q4 go?");
  });
});
