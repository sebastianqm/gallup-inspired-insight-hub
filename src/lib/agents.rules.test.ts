import { describe, expect, it } from "vitest";
import { coachPreRule, coachValidators, evidenceChecks, numbersIn, nextStage, postRoute, preRoute, unsupportedNumbers } from "./agents.rules";

describe("orchestrator rules", () => {
  it("refuses block edits by rule before the model", () => expect(preRoute("Create a new block for remote teams.", "Manager")?.reason_code).toBe("block_edit_request"));
  it("clarifies empty or very long input", () => {
    expect(preRoute("  ", "Manager")?.route).toBe("clarify");
    expect(preRoute("a".repeat(1001), "Manager")?.reason_code).toBe("invalid_input");
  });
  it("sends low-confidence routes to clarify", () => expect(postRoute({ route: "data", reason_code: "data_question", confidence: 0.4 }, { blockId: null, role: "Manager", coachSessionOpen: false }).reason_code).toBe("low_confidence"));
  it("never routes to coach without a selected block", () => expect(postRoute({ route: "coach", reason_code: "coach_help", confidence: 0.9 }, { blockId: null, role: "Manager", coachSessionOpen: false }).reason_code).toBe("coach_without_block"));
  it("keeps vague follow-ups with an open coach session", () => expect(postRoute({ route: "clarify", reason_code: "unclear", confidence: 0.9 }, { blockId: "REC_02", role: "Manager", coachSessionOpen: true }).rule_id).toBe("coach_followup"));
  it("treats invalid model output as clarify", () => expect(postRoute({ route: "x" }, { blockId: null, role: "Manager", coachSessionOpen: false }).reason_code).toBe("model_output_invalid"));
  it("routes a dollar question to the data agent", () => {
    const d = postRoute({ route: "data", reason_code: "financial_question", confidence: 0.9 }, { blockId: null, role: "Manager", coachSessionOpen: false, message: "How much did my team recover this cycle?" });
    expect(d).toMatchObject({ route: "data", reason_code: "financial_question" });
  });
  it("forces financial questions to data even if the model misroutes them", () =>
    expect(postRoute({ route: "evidence", reason_code: "financial_question", confidence: 0.9 }, { blockId: null, role: "Manager", coachSessionOpen: false }).route).toBe("data"));
});

describe("number check", () => {
  it("accepts numbers that are in the rows", () => expect(unsupportedNumbers("Q04 is 3.11 with 9 respondents.", [3.11, 9])).toEqual([]));
  it("rejects invented numbers", () => expect(unsupportedNumbers("Recognition rose by 20%.", [3.11])).toEqual(["20"]));
  it("reads thousands separators as one number", () => expect(numbersIn("The estimate is $1,450.45 across 12,000 employees.")).toEqual(["1450.45", "12000"]));
  it("accepts $1,450.45 when 1450.45 is in the rows", () => expect(unsupportedNumbers("Estimated impact is $1,450.45.", [1450.45])).toEqual([]));
  it("rejects $1,450 when only 1450.45 is allowed (no silent money rounding)", () => expect(unsupportedNumbers("Estimated impact is $1,450.", [1450.45])).toEqual(["1450"]));
  it("accepts 1,450 when 1450 is in the rows", () => expect(unsupportedNumbers("Cost is 1,450 USD.", [1450])).toEqual([]));
});

describe("evidence checks", () => {
  it("accepts the absenteeism answer citing SRC_002 with no causal wording", () => {
    const out = {
      mode: "question",
      items: [{
        block_id: null,
        insight: "The 78% figure comes from the Gallup Q12 meta-analysis.",
        evidence: "Top-quartile business units show 78% lower absenteeism than bottom-quartile units [SRC_002].",
        source_ids: ["SRC_002"],
        explanation: "It is a reported association, not proof of causation; the figure comes from the source summary.",
        coverage: "supported",
      }],
    };
    const checks = evidenceChecks(out, { packetSourceIds: ["SRC_002"], tableSourceIds: ["SRC_001", "SRC_002", "SRC_003", "SRC_004"], packetValues: [78], mode: "question", planOrder: [] });
    expect(checks.every((c) => c.pass)).toBe(true);
  });
  it("rejects causal wording about the same figure", () => {
    const out = { mode: "question", items: [{ block_id: null, insight: "x", evidence: "Engagement causes 78% lower absenteeism.", source_ids: ["SRC_002"], explanation: "x", coverage: "supported" }] };
    const checks = evidenceChecks(out, { packetSourceIds: ["SRC_002"], tableSourceIds: ["SRC_002"], packetValues: [78], mode: "question", planOrder: [] });
    expect(checks.find((c) => c.name === "claim")!.pass).toBe(false);
  });
});

describe("coach rules", () => {
  it("blocks another block ID", () => expect(coachPreRule("Can we do REC_01 instead?", "REC_02")).toBe("out_of_block"));
  it("escalates medical topics to HR", () => expect(coachPreRule("She's been out on medical leave", "REC_02")).toBe("escalate_hr"));
  it("stage only moves forward", () => {
    expect(nextStage("run", "prepare")).toBe("run");
    expect(nextStage("prepare", "record")).toBe("record");
  });
  it("rejects causal claims and invented numbers", () => {
    const v = coachValidators({ status: "answer", stage: "prepare", reply: "This will increase engagement by 20%.", used_fields: ["instructions"] }, { blockId: "REC_02", contextValues: [15] });
    expect(v.find((x) => x.name === "d_numbers")!.pass).toBe(false);
    expect(v.find((x) => x.name === "e_claim")!.pass).toBe(false);
  });
});

describe("coach without block", () => {
  it("a coaching request with no block selected asks to select a block", () =>
    expect(postRoute({ route: "clarify", reason_code: "unclear", confidence: 0.9 }, { blockId: null, role: "Manager", coachSessionOpen: false, message: "Help me prepare the Specific Recognition 1:1." }).reason_code).toBe("coach_without_block"));
});

describe("coach session routing", () => {
  it("a block ID inside an open coach session goes to the coach", () =>
    expect(preRoute("Can we do REC_01 instead?", "Manager", { blockId: "REC_02", coachSessionOpen: true })?.route).toBe("coach"));
});
