import { describe, expect, it } from "vitest";
import { contrastRatio, publishIssues, validateImage, diffConfig, EMPTY_CONFIG } from "./customization.rules";

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]);

describe("customization rules", () => {
  it("blocks text contrast below 4.5:1", () => {
    expect(publishIssues({ content: {}, theme: { foreground: "#aaaaaa", background: "#ffffff" }, media: {} }).some(i => i.includes("Text on background"))).toBe(true);
    expect(publishIssues({ content: {}, theme: { foreground: "#000000", background: "#ffffff" }, media: {} })).toEqual([]);
  });
  it("computes WCAG contrast", () => { expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 0); });
  it("rejects images over 2 MB", () => {
    const big = new Uint8Array(2 * 1024 * 1024 + 1); big.set(png);
    expect(validateImage(big, "image/png")).toMatch(/2 MB/);
    expect(validateImage(png, "image/png")).toBeNull();
  });
  it("rejects SVG and mismatched types", () => {
    expect(validateImage(new TextEncoder().encode("<svg onload=alert(1)>"), "image/svg+xml")).toMatch(/PNG, JPG or WEBP/);
    expect(validateImage(png, "image/jpeg")).toMatch(/does not match/);
  });
  it("only accepts registered content keys as plain text", () => {
    expect(publishIssues({ content: { "app.secret": "x" }, theme: {}, media: {} })[0]).toMatch(/Unknown content key/);
    expect(publishIssues({ content: { "app.name": "<script>" }, theme: {}, media: {} })[0]).toMatch(/plain text/);
    expect(publishIssues({ content: { "app.name": "Acme Huddle" }, theme: {}, media: {} })).toEqual([]);
  });
  it("summarizes changes", () => {
    expect(diffConfig(EMPTY_CONFIG, { ...EMPTY_CONFIG, content: { "app.name": "X" } })).toEqual(["Text: app.name"]);
  });
});
