import { expect, it } from "vitest";
import { conversationContext } from "./chat-context.rules";
it("retains the first topic and full message contents beyond forty turns", () => {
  const messages = [{ role: "user", content: "Recognition for my team " + "x".repeat(500) }, ...Array.from({ length: 45 }, (_, n) => ({ role: "assistant", content: `Turn ${n}` }))];
  const context = conversationContext(messages);
  expect(context).toContain(messages[0]?.content ?? "missing");
  expect(context).toContain("Turn 44");
});