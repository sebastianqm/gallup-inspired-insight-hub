import { describe, expect, it } from "vitest";
import { hasAccess, sumKnownCosts } from "./access.rules";
describe("Developer management rules", () => {
  it("only developers can open user management", () => { expect(hasAccess("manager", "module:admin", { "module:admin": true })).toBe(false); expect(hasAccess("developer", "module:admin")).toBe(true); });
  it("only developers can open live journeys", () => { expect(hasAccess("manager", "module:journey", { "module:journey": true })).toBe(false); expect(hasAccess("developer", "module:journey")).toBe(true); });
  it("denied modules are unavailable", () => { expect(hasAccess("manager", "module:coach", { "module:coach": false })).toBe(false); });
  it("denied agents are unavailable", () => { expect(hasAccess("manager", "agent:data", { "agent:data": false })).toBe(false); });
  it("disabled accounts have no access", () => { expect(hasAccess("developer", "module:admin", {}, false)).toBe(false); });
  it("only HR and developers manage the block library", () => {
    expect(hasAccess("hr", "module:library")).toBe(true);
    expect(hasAccess("developer", "module:library")).toBe(true);
    expect(hasAccess("manager", "module:library")).toBe(false);
    expect(hasAccess("manager", "module:library", { "module:library": true })).toBe(false);
  });
  it("HR sees only the library by default and no agents", () => {
    expect(hasAccess("hr", "module:home")).toBe(false);
    expect(hasAccess("hr", "module:admin")).toBe(false);
    expect(hasAccess("hr", "agent:coach")).toBe(false);
    expect(hasAccess("hr", "module:home", { "module:home": true })).toBe(true);
  });
  it("unknown costs remain unknown and currencies stay separate", () => { expect(sumKnownCosts([{ cost: null, currency: "credits" }])).toEqual({}); expect(sumKnownCosts([{ cost: 2, currency: "credits" }, { cost: 1, currency: "USD" }])).toEqual({ credits: 2, USD: 1 }); });
  it("managers see their team follow-up; only HR/Dev open the library financial tab", () => {
    expect(hasAccess("manager", "module:followup")).toBe(true);
    expect(hasAccess("manager", "module:library")).toBe(false);
    expect(hasAccess("hr", "module:library")).toBe(true);
    expect(hasAccess("developer", "module:library")).toBe(true);
  });
  it("employees see nothing new: no follow-up, no library", () => {
    expect(hasAccess("employee", "module:followup")).toBe(false);
    expect(hasAccess("employee", "module:library")).toBe(false);
  });
});