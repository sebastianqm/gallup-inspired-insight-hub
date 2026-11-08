import { describe, expect, it } from "vitest";
import { coachPortrait } from "./coach-portrait";

describe("Coach portrait department identity", () => {
  for (const [department, filename] of [
    ["Store Operations", "store-operations"], ["Customer Service", "customer-service"],
    ["Merchandising", "merchandising"], ["Supply Chain", "supply-chain"],
    ["Finance", "finance"], ["Digital", "digital"], ["Technology", "technology"],
  ]) {
    it(`matches ${department}`, () => {
      expect(coachPortrait(department, "Manager").src).toContain(`${filename}.jpg`);
      expect(coachPortrait(department, "Manager").src).not.toBe(coachPortrait().src);
    });
  }
  it("uses neutral identity for HR", () => expect(coachPortrait("Finance", "HR").src).toBe(coachPortrait().src));
  it("uses neutral identity for developers", () => expect(coachPortrait("Technology", "Developer").src).toBe(coachPortrait().src));
  it("uses neutral identity for unlisted departments", () => expect(coachPortrait("Legal", "Manager").src).toBe(coachPortrait().src));
  for (const [department, name] of [["Store Operations", "Lucía"], ["Customer Service", "Marcus"], ["Merchandising", "Grace"], ["Supply Chain", "Raj"], ["Finance", "Denise"], ["Digital", "Ethan"], ["Technology", "Layla"], ["Default", "Daniel"]]) {
    it(`names ${department} coach ${name}`, () => expect(coachPortrait(department).name).toBe(name));
  }
});