import { describe, expect, it } from "vitest";
import { forgetIntent, memoryForContext } from "@/lib/coach-memory.rules";

describe("coach memory", () => {
  it("detects a request not to remember", () => {
    expect(forgetIntent("Por favor no lo recuerdes en el futuro")).toBe("last");
    expect(forgetIntent("Olvida todo lo que te mandé")).toBe("all");
    expect(forgetIntent("Forget that transcript")).toBe("last");
    expect(forgetIntent("¿Cómo le hablo a mi equipo sobre reconocimiento?")).toBeNull();
  });
  it("treats reminders as ordinary coaching messages, never deletion requests", () => {
    expect(forgetIntent("No olvides que el jueves tengo 1:1 con el equipo")).toBeNull();
    expect(forgetIntent("Don't forget to remind me about the survey")).toBeNull();
    expect(forgetIntent("No te olvides de la encuesta")).toBeNull();
  });
  it("never gives the coach forgotten items", () => {
    const r = memoryForContext([
      { title: "a", kind: "note", content: "keep", created_at: "2026-12-01", forgotten_at: null },
      { title: "b", kind: "note", content: "gone", created_at: "2026-12-02", forgotten_at: "2026-12-02" },
    ]);
    expect(r.map((x) => x.text)).toEqual(["keep"]);
  });
});
