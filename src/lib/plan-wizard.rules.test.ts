import { describe, expect, it } from "vitest";
import { WIZARD_STEPS, adjustBlocker, canJumpTo, entryStep, scheduleBlocker } from "./plan-wizard.rules";

describe("Guided plan creation entry step", () => {
  it("starts at step 1 when no plan exists", () => {
    expect(entryStep(null)).toBe(1);
    expect(entryStep(undefined)).toBe(1);
  });
  it("opens a new recommendation at step 2 and a draft at step 3", () => {
    expect(entryStep({ status: "proposed", is_draft: false })).toBe(2);
    expect(entryStep({ status: "proposed", is_draft: true })).toBe(3);
  });
  it("accepted, in-progress, completed and removed plans are read-only (no wizard)", () => {
    expect(entryStep({ status: "accepted" })).toBeNull();
    expect(entryStep({ status: "in_progress" })).toBeNull();
    expect(entryStep({ status: "completed" })).toBeNull();
    expect(entryStep({ status: "removed" })).toBeNull();
  });
  it("has five named steps", () => {
    expect(WIZARD_STEPS.map((s) => s.label)).toEqual(["Focus area", "Recommendation", "Adjust", "Schedule", "Review and accept"]);
  });
});

describe("Per-step validation", () => {
  const checks = [
    { name: "At least one block", hard: true, pass: true },
    { name: "Steps are linked", hard: true, pass: false },
    { name: "Basic Needs first", hard: false, pass: false },
  ];
  it("step 3 names the first failing hard check", () => {
    expect(adjustBlocker(checks, false, "")).toBe("Steps are linked");
  });
  it("step 3 requires the 5-block exception reason when used", () => {
    const ok = checks.map((c) => ({ ...c, pass: true }));
    expect(adjustBlocker(ok, true, "")).toBe("5-block exception reason");
    expect(adjustBlocker(ok, true, "Two focus areas at once")).toBeNull();
  });
  it("step 4 needs a due date on every step", () => {
    expect(scheduleBlocker([])).toBe("Add at least one block");
    expect(scheduleBlocker([{ due_date: "2026-11-10" }, { due_date: null }])).toBe("Every step needs a due date");
    expect(scheduleBlocker([{ due_date: "2026-11-10" }, { due_date: "2026-11-17" }])).toBeNull();
  });
});

describe("Step bar navigation", () => {
  it("finished steps can be clicked, later steps cannot be skipped", () => {
    expect(canJumpTo(1, 3)).toBe(true);
    expect(canJumpTo(3, 3)).toBe(true);
    expect(canJumpTo(4, 3)).toBe(false);
  });
});
