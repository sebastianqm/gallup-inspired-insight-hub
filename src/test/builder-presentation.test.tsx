import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EvidenceCards } from "@/components/hu/ChatPanel";

describe("Builder evidence presentation", () => {
  it("shows action names and citations without internal identifiers or technical build details", () => {
    const html = renderToStaticMarkup(<EvidenceCards
      simple
      actionNames={{ PUR_02: "Beneficiary Contact Moment" }}
      items={[{
        block_id: "PUR_02",
        insight: "People served by the team can say what helped.",
        evidence: "Observed in earlier plans.",
        source_ids: ["SRC_001"],
        explanation: "A simple action with supporting evidence.",
        coverage: "supported",
        sources: [{ source_id: "SRC_001", citation: "Gallup recognition research", url: null, read_in_full: true }],
      }]}
      packetSources={[{ source_id: "SRC_001", origin: "library" }]}
      scores={[{ block_id: "PUR_02", score_final: 4 }]}
      traceId="trace-technical-id"
    />);

    expect(html).toContain("Beneficiary Contact Moment");
    expect(html).toContain("Gallup recognition research");
    expect(html).not.toContain("PUR_02");
    expect(html).not.toContain("SRC_001");
    expect(html).not.toContain("How this was built");
    expect(html).not.toContain("trace-technical-id");
  });
});
