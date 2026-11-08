import { describe, expect, it } from "vitest";
import { humanValue, visibleResultColumns } from "./chat-presentation.rules";
describe("manager result values", () => {
  it("removes internal identifiers without losing focus areas", () => {
    expect(visibleResultColumns(["blocks", "status", "item_id", "plan_id", "team_id"])).toEqual(["blocks", "status", "item_id"]);
  });
  it("distinguishes missing data from privacy suppression", () => {
    expect(humanValue("due_date", null, "es")).toBe("No disponible");
    expect(humanValue("mean_score", null, "es", { suppressed: true })).toBe("Oculto por privacidad");
  });
});