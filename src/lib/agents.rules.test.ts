import { describe, expect, it } from "vitest";
import { coachPreRule, coachValidators, nextStage, postRoute, preRoute, unsupportedNumbers } from "./agents.rules";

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
});

describe("number check", () => {
  it("accepts numbers that are in the rows", () => expect(unsupportedNumbers("Q04 is 3.11 with 9 respondents.", [3.11, 9])).toEqual([]));
  it("rejects invented numbers", () => expect(unsupportedNumbers("Recognition rose by 20%.", [3.11])).toEqual(["20"]));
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
