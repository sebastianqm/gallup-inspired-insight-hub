import { describe, expect, it } from "vitest";
import { fallbackGreeting, greetingIsFresh, greetingTurnCount, managerFirstName, greetingLanguage, welcomeBackDue, GREETING_TIMEOUT_MS } from "./coach-greeting.rules";
describe("Coach greetings", () => {
  for (const language of ["en", "es"] as const) {
    it(`avoids last five ${language} greetings`, () => {
      const history: string[] = [];
      for (let i = 0; i < 30; i++) {
        const next = fallbackGreeting(language, "Lucía", "Emily", history, false, 0);
        expect(greetingIsFresh(next, history)).toBe(true);
        history.unshift(next); history.splice(5);
      }
    });
  }
  it("rejects repeated opening words", () => expect(greetingIsFresh("Hi Emily I'm Lucía. What's new?", ["Hi Emily I'm Lucía. How are you?"])).toBe(false));
  it("rejects similar hello structure", () => expect(greetingIsFresh("Hello Emily. What is on your mind?", ["Hi Emily. Where would you like to start?"])).toBe(false));
  it("does not count greeting as a turn", () => expect(greetingTurnCount(0, "greeting")).toBe(0));
  it("counts only manager turns", () => expect(greetingTurnCount(0, "manager")).toBe(1));
  it("skips Store Manager (E0001)", () => expect(managerFirstName("Store Manager (E0001)")).toBeNull());
  it("uses genuine first name", () => expect(managerFirstName("Emily Johnson")).toBe("Emily"));
  it("skips email names", () => expect(managerFirstName("user@example.com")).toBeNull());
  it("uses last Spanish message", () => expect(greetingLanguage("Quiero preparar la conversación", "en-US")).toBe("es"));
  it("falls back to browser Spanish", () => expect(greetingLanguage(null, "es-MX")).toBe("es"));
  it("does not welcome back before eight hours", () => expect(welcomeBackDue(new Date(0).toISOString(), 8 * 3600000)).toBe(false));
  it("welcomes back after eight hours", () => expect(welcomeBackDue(new Date(0).toISOString(), 8 * 3600000 + 1)).toBe(true));
  it("limits model greeting to seven seconds", () => expect(GREETING_TIMEOUT_MS).toBe(7000));
});