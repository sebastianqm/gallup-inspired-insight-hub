import { describe, expect, it } from "vitest";
import { availableBlock, maturityLabel, rankPortfolio, selectionWithinLimit } from "./maturity.rules";
describe("block maturity", () => {
  it("limits the default active selection to 20", () => { expect(selectionWithinLimit(Array.from({length:20},(_,i)=>String(i)))).toBe(true); expect(selectionWithinLimit(Array.from({length:21},(_,i)=>String(i)))).toBe(false); });
  it("prioritizes observed performance without treating unknown as zero", () => { expect(rankPortfolio([{block_id:"unknown",observations:0,avg_delta:null},{block_id:"lower",observations:9,avg_delta:0.1},{block_id:"best",observations:2,avg_delta:0.5}]).map(b=>b.block_id)).toEqual(["best","lower","unknown"]); });
  it("permits approved trials only before their lifespan expires", () => { const b={block_id:"new",status:"active",maturity:"trial",trial_ends_at:"2026-10-25T00:00:00Z"}; expect(availableBlock(b,Date.parse("2026-10-24T00:00:00Z"))).toBe(true); expect(availableBlock(b,Date.parse("2026-10-25T00:00:00Z"))).toBe(false); expect(maturityLabel(b,Date.parse("2026-10-25T00:00:00Z"))).toBe("Ready for decision"); });
  it("does not make drafts available",()=>{expect(availableBlock({block_id:"draft",status:"draft",maturity:"draft"},Date.now())).toBe(false);});
  it("keeps inactive blocks unavailable regardless of origin or maturity",()=>{expect(availableBlock({block_id:"old",status:"candidate",maturity:"ready"},Date.now())).toBe(false);});
});