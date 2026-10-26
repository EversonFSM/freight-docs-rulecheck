import { describe, expect, it } from "vitest";
import { textMatches } from "@/lib/source-highlights";

describe("source highlights", () => {
  it("finds a weight printed in Brazilian format", () => {
    expect(textMatches("P.B. 12.345,600 kg", { kind: "num", v: 12345.6 })).toBe(true);
  });
  it("finds a value printed in English format", () => {
    expect(textMatches("USD 1,234.50", { kind: "num", v: 1234.5 })).toBe(true);
  });
  it("does not match a number inside a longer number", () => {
    expect(textMatches("112345", { kind: "num", v: 12345 })).toBe(false);
  });
  it("matches carrier names ignoring accents and punctuation", () => {
    expect(textMatches("BBM LOGÍSTICA S.A.", { kind: "text", v: "BBM Logistica SA" })).toBe(true);
  });
});
