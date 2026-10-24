import { describe, expect, it } from "vitest";
import { hasAccess, sumKnownCosts } from "./access.rules";
describe("Developer management rules", () => {
  it("only developers can open user management", () => { expect(hasAccess("manager", "module:admin", { "module:admin": true })).toBe(false); expect(hasAccess("developer", "module:admin")).toBe(true); });
  it("only developers can open live journeys", () => { expect(hasAccess("manager", "module:journey", { "module:journey": true })).toBe(false); expect(hasAccess("developer", "module:journey")).toBe(true); });
  it("denied modules are unavailable", () => { expect(hasAccess("manager", "module:coach", { "module:coach": false })).toBe(false); });
  it("denied agents are unavailable", () => { expect(hasAccess("manager", "agent:data", { "agent:data": false })).toBe(false); });
  it("disabled accounts have no access", () => { expect(hasAccess("developer", "module:admin", {}, false)).toBe(false); });
  it("unknown costs remain unknown and currencies stay separate", () => { expect(sumKnownCosts([{ cost: null, currency: "credits" }])).toEqual({}); expect(sumKnownCosts([{ cost: 2, currency: "credits" }, { cost: 1, currency: "USD" }])).toEqual({ credits: 2, USD: 1 }); });
});