import { describe, it, expect } from "vitest";
import { conversationIntent, previousTurnFailed, replyLanguage, analystReplyChecks, latestWave } from "./conversation.rules";
import { preRoute } from "./agents.rules";
import { languageFollowUp, withLanguage } from "./chat-chart.rules";

describe("conversation route", () => {
  for (const m of ["Hola", "Hello", "Gracias", "No te entiendo", "¿Qué pasó?"]) it(`routes ${m} to the analyst`, () => expect(preRoute(m, "Manager")?.route).toBe("conversation"));
  it("Hola is answered in Spanish, Hello in English", () => { expect(replyLanguage("Hola", [])).toBe("es"); expect(replyLanguage("Hello", [])).toBe("en"); });
  it("¿Qué pasó? after a failed turn knows it failed", () => { expect(previousTurnFailed([{ role: "user" }, { role: "assistant" }], { status: "failed" })).toBe(true); expect(previousTurnFailed([{ role: "user" }], null)).toBe(true); expect(previousTurnFailed([{ role: "user" }, { role: "assistant" }], { status: "answered" })).toBe(false); });
  it("'ingles' after a Spanish answer re-asks in English", () => {
    const lang = languageFollowUp("ingles"); expect(lang).toBe("English");
    const m = withLanguage("Gracias", lang!); expect(preRoute(m, "Manager")?.route).toBe("conversation"); expect(replyLanguage(m, [{ role: "user", content: "Gracias" }])).toBe("es" === "es" ? "en" : "en");
  });
  it("rejects system words, IDs, example lists, extra numbers and a second question", () => {
    const c = (t: string) => analystReplyChecks(t, { managerMessage: "Hola", previousReply: null, lang: "es", allowedText: ["11"], strictIds: true }).filter(x => !x.pass).map(x => x.name);
    expect(c("No hay fuentes en el paquete, la cobertura es none.")).toContain("l_no_system_words");
    expect(c("¿Por qué se recomendó REC_02?")).toContain("g_no_field_names");
    expect(c("Por ejemplo: ¿cuál es el más bajo?")).toContain("n_no_example_lists");
    expect(c("¿Te refieres a los 12 planes?")).toContain("o_numbers_from_context");
    expect(c("¿Hola? ¿Qué tal?")).toContain("k_one_question");
    expect(c("¿Te refieres a los 11 planes completados o a los que están en curso?")).toEqual([]);
  });
  it("latest wave is the most recent of any kind by real date", () => {
    expect(latestWave([{ wave_id: "H202601", item_id: "Q01" }, { wave_id: "W2", item_id: "Q04" }, { wave_id: "W0", item_id: "Q01" }])).toEqual({ wave_id: "W2", date: "2026-05-11", kind: "pulse", areas: ["Q04"] });
  });
});
