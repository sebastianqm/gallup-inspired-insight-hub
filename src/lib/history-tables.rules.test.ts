import { describe, expect, it } from "vitest";
import { trialLinksAt, historicalSequenceValid, pulseAnswerAudit } from "./plan-screens.rules";
const blk = (block_id: string) => ({ block_id, name: block_id, q12_item: "Q01", status: "active", duration_minutes: 10, evidence_source_ids: [], eligibility_rules: {}, exclusion_rules: {} });
const blocks = ["A", "B", "C", "D"].map(blk);
const plan = (ids: string[], created_at: string) => ({ focus_item: "Q01", size_exception: false, created_at, plan_blocks: ids.map((block_id, i) => ({ block_id, position: i + 1, decision: "accepted", replaced_by_block_id: null })) });
const ev = (kind: string, f: string, t: string, created_at: string) => ({ kind, from_block_id: f, to_block_id: t, created_at });
describe("System Check 12: links as they existed when the plan was made", () => {
  const events = [ev("suggested", "A", "B", "2026-03-01"), ev("removed", "A", "B", "2026-06-01"), ev("suggested", "B", "C", "2026-03-01")];
  it("uses trial links suggested before creation and not yet removed", () => {
    expect(trialLinksAt(events, [], "2026-04-01").map(e => e.to_block_id).sort()).toEqual(["B", "C"]);
    expect(trialLinksAt(events, [], "2026-07-01").map(e => e.to_block_id)).toEqual(["C"]);
    expect(trialLinksAt(events, [], "2026-02-01")).toEqual([]);
  });
  it("a plan made before the removal stays valid, one made after it does not", () => {
    expect(historicalSequenceValid(plan(["A", "B"], "2026-04-01"), blocks, [], events)).toBe(true);
    expect(historicalSequenceValid(plan(["A", "B"], "2026-07-01"), blocks, [], events)).toBe(false);
  });
  it("allows at most one trial-only step", () => {
    expect(historicalSequenceValid(plan(["A", "B", "C"], "2026-04-01"), blocks, [], events)).toBe(false);
    expect(historicalSequenceValid(plan(["A", "B", "C"], "2026-04-01"), blocks, [{ from_block_id: "A", to_block_id: "B" }], events)).toBe(true);
  });
  it("ignores current trial links on the catalog", () => {
    expect(historicalSequenceValid(plan(["A", "D"], "2026-04-01"), blocks, [{ from_block_id: "A", to_block_id: "D", trial: true }], [])).toBe(false);
  });
});
describe("Simulated pulses match their answers", () => {
  const f = { followup_date: "2026-05-01", n_pulse: 2, pulse_score: 4.13, comparable: true };
  const members = [{ employee_id: "e1", hire_date: "2025-01-01", termination_date: null }, { employee_id: "e2", hire_date: null, termination_date: "2026-08-01" }, { employee_id: "e3", hire_date: "2026-06-01", termination_date: null }];
  const ok = [{ employee_id: "e1", score: 4.25, answered_at: "2026-05-02T10:00:00Z" }, { employee_id: "e2", score: 4, answered_at: "2026-05-06T10:00:00Z" }];
  it("passes when count, members, window and rounded mean match", () => { expect(pulseAnswerAudit(f, ok, members).pass).toBe(true); expect(pulseAnswerAudit({ ...f, pulse_score: 4.12 }, ok, members).pass).toBe(true); });
  it("fails on wrong count, mean, non-member or late answer", () => {
    expect(pulseAnswerAudit({ ...f, n_pulse: 3 }, ok, members).countOk).toBe(false);
    expect(pulseAnswerAudit({ ...f, pulse_score: 4.2 }, ok, members).meanOk).toBe(false);
    expect(pulseAnswerAudit(f, [ok[0]!, { ...ok[1]!, employee_id: "e3" }], members).outsideTeam).toBe(1);
    expect(pulseAnswerAudit(f, [ok[0]!, { ...ok[1]!, answered_at: "2026-05-09T10:00:00Z" }], members).outsideWindow).toBe(1);
  });
  it("returns counts only, never individual answers", () => { expect(Object.values(pulseAnswerAudit(f, ok, members)).every(v => typeof v !== "object")).toBe(true); });
});
