import { describe, expect, it } from "vitest";
import { memberProgress, shouldStartPlan } from "./lifecycle.rules";
import { hasAccess } from "./access.rules";
const accepted = "2026-10-24T10:00:00Z";
describe("plan start rules", () => {
  it("stays accepted before 24 hours without a member view", () => {
    expect(shouldStartPlan({ status: "accepted", accepted_at: accepted }, new Date("2026-10-25T09:59:00Z"), false)).toBe(false);
  });
  it("starts after 24 hours", () => {
    expect(shouldStartPlan({ status: "accepted", accepted_at: accepted }, new Date("2026-10-25T10:00:00Z"), false)).toBe(true);
  });
  it("starts immediately when a team member views it", () => {
    expect(shouldStartPlan({ status: "accepted", accepted_at: accepted }, new Date("2026-10-24T11:00:00Z"), true)).toBe(true);
  });
  it("never restarts non-accepted plans", () => {
    expect(shouldStartPlan({ status: "proposed", accepted_at: null }, new Date(), true)).toBe(false);
  });
  it("computes member progress", () => {
    expect(memberProgress(["A"], ["A", "B"])).toBe(0.5);
  });
  it("employees only open their team plan", () => {
    expect(hasAccess("employee", "module:myplan")).toBe(true);
    expect(hasAccess("employee", "module:builder")).toBe(false);
    expect(hasAccess("manager", "module:myplan")).toBe(false);
    expect(hasAccess("employee", "agent:coach")).toBe(false);
  });
});
