import { describe, expect, it } from "vitest";
import { analystPortrait, replyFace } from "./analyst-portrait";
import { analystFallbackGreeting, factSentence, greetingNumbersSupported, wavePeriod } from "./analyst-greeting.rules";
import { greetingIsFresh, greetingTurnCount } from "./coach-greeting.rules";

describe("Ask HuddleUp analysts", () => {
  for (const [department, name] of [["Store Operations", "Diego"], ["Customer Service", "Hannah"], ["Merchandising", "Kenji"], ["Supply Chain", "Amara"], ["Finance", "Noah"], ["Digital", "Sofía"], ["Technology", "Omar"]]) {
    it(`names ${department} analyst ${name}`, () => {
      expect(analystPortrait(department, "Manager").name).toBe(name);
      expect(analystPortrait(department, "Manager").alt).toBe(`${name}, AI analyst for ${department}`);
    });
  }
  it("uses Priya for HR, developers and unlisted areas", () => {
    expect(analystPortrait("Finance", "HR").name).toBe("Priya");
    expect(analystPortrait("Technology", "Developer").name).toBe("Priya");
    expect(analystPortrait("Legal", "Manager").name).toBe("Priya");
  });
  it("shows the coach face for coach replies", () => expect(replyFace("coach")).toBe("coach"));
  it("shows the analyst face for data replies", () => expect(replyFace("data")).toBe("analyst"));
  it("shows the analyst face for evidence replies", () => expect(replyFace("evidence")).toBe("analyst"));
  it("does not count the greeting as a question", () => expect(greetingTurnCount(0, "greeting")).toBe(0));
  it("rejects a greeting number that is not in the database fact", () => expect(greetingNumbersSupported("Your team has 5 plans in progress. What next?", "Your team has 2 plans in progress.")).toBe(false));
  it("accepts the database number", () => expect(greetingNumbersSupported("You have 2 plans in progress. What next?", "Your team has 2 plans in progress.")).toBe(true));
  it("rejects any number when there is no fact", () => expect(greetingNumbersSupported("I found 3 things. Ready?", null)).toBe(false));
  it("builds the plan fact from the real count", () => expect(factSentence("en", { plansInProgress: 2, latestWave: null }, 0.9)).toBe("Your team has 2 plans in progress."));
  it("omits facts when nothing is known", () => expect(factSentence("es", { plansInProgress: 0, latestWave: null }, 0.9)).toBeNull());
  it("reads survey periods", () => expect(wavePeriod("H202601", "es")).toBe("enero 2026"));
  for (const language of ["en", "es"] as const) {
    it(`never repeats the last five ${language} greetings and keeps numbers from the fact`, () => {
      const history: string[] = [];
      for (let i = 0; i < 30; i++) {
        const fact = i % 2 ? factSentence(language, { plansInProgress: 3, latestWave: "H202601" }, 0.9) : null;
        const next = analystFallbackGreeting(language, "Diego", "Emily", history, fact, false, 0);
        expect(greetingIsFresh(next, history)).toBe(true);
        expect(greetingNumbersSupported(next, fact)).toBe(true);
        expect(next.trim().endsWith("?")).toBe(true);
        history.unshift(next); history.splice(5);
      }
    });
  }
});
