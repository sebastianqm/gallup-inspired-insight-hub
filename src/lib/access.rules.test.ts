import { describe, expect, it } from "vitest";
import { hasAccess, moduleFromPath, sumKnownCosts } from "./access.rules";
describe("Developer management rules", () => {
  it("Team plans is HR/Dev only even with manager overrides", () => { expect(moduleFromPath("/hr-plans")).toBe("hrplans"); expect(hasAccess("hr","module:hrplans")).toBe(true); expect(hasAccess("developer","module:hrplans")).toBe(true); expect(hasAccess("manager","module:hrplans",{"module:hrplans":true})).toBe(false); expect(hasAccess("employee","module:hrplans",{"module:hrplans":true})).toBe(false); expect(hasAccess("hr","module:hrplans",{"module:hrplans":false})).toBe(false); });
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
  it("HR lands on the Organization overview but has no agent or admin access by default", () => {
    expect(hasAccess("hr", "module:home")).toBe(true);
    expect(hasAccess("hr", "module:admin")).toBe(false);
    expect(hasAccess("hr", "agent:coach")).toBe(false);
    expect(hasAccess("hr", "module:home", { "module:home": false })).toBe(false);
  });
  it("unknown costs remain unknown and currencies stay separate", () => { expect(sumKnownCosts([{ cost: null, currency: "credits" }])).toEqual({}); expect(sumKnownCosts([{ cost: 2, currency: "credits" }, { cost: 1, currency: "USD" }])).toEqual({ credits: 2, USD: 1 }); });
  it("managers retain their team financial follow-up", () => {
    expect(hasAccess("manager", "module:followup")).toBe(true);
    expect(hasAccess("manager", "module:library")).toBe(false);
    expect(hasAccess("hr", "module:library")).toBe(true);
    expect(hasAccess("developer", "module:library")).toBe(true);
  });
  it("employees see nothing new: no follow-up, no library", () => {
    expect(hasAccess("employee", "module:followup")).toBe(false);
    expect(hasAccess("employee", "module:library")).toBe(false);
  });
  it("Financial impact is a standalone module for HR and Dev only", () => {
    expect(moduleFromPath("/financial")).toBe("financial");
    expect(hasAccess("hr", "module:financial")).toBe(true);
    expect(hasAccess("developer", "module:financial")).toBe(true);
    expect(hasAccess("manager", "module:financial", { "module:financial": true })).toBe(false);
    expect(hasAccess("employee", "module:financial", { "module:financial": true })).toBe(false);
  });
  it("financial module denial and disabled accounts remain enforced", () => {
    expect(hasAccess("hr", "module:financial", { "module:financial": false })).toBe(false);
    expect(hasAccess("developer", "module:financial", {}, false)).toBe(false);
    expect(hasAccess("developer", "module:financial", { "module:library": false })).toBe(true);
  });
});
describe("Block Network module", () => {
  it("is developer-only and maps from /network", () => {
    expect(moduleFromPath("/network")).toBe("network");
    expect(hasAccess("developer", "module:network")).toBe(true);
    expect(hasAccess("manager", "module:network", { "module:network": true })).toBe(false);
    expect(hasAccess("hr", "module:network")).toBe(false);
  });
});
describe("Organization module", () => {
  it("is open to managers and developers, not HR or employees", () => {
    expect(hasAccess("manager", "module:org")).toBe(true);
    expect(hasAccess("developer", "module:org")).toBe(true);
    expect(hasAccess("hr", "module:org")).toBe(false);
    expect(hasAccess("employee", "module:org")).toBe(false);
    expect(moduleFromPath("/org")).toBe("org");
  });
});
