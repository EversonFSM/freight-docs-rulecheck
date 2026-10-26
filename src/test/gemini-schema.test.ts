import { describe, expect, it } from "vitest";
import { toGeminiSchema } from "@/lib/gemini-schema";

describe("toGeminiSchema", () => {
  it("maps nullable string unions to STRING with nullable", () => {
    expect(toGeminiSchema({ type: ["string", "null"] })).toEqual({ type: "STRING", nullable: true });
  });
  it("maps plain numbers without nullable", () => {
    expect(toGeminiSchema({ type: "number" })).toEqual({ type: "NUMBER" });
  });
  it("maps nullable number unions to NUMBER with nullable", () => {
    expect(toGeminiSchema({ type: ["number", "null"] })).toEqual({ type: "NUMBER", nullable: true });
  });
  it("drops null from enums and marks nullable", () => {
    expect(toGeminiSchema({ type: ["string", "null"], enum: ["collect", "prepaid", null] })).toEqual({
      type: "STRING",
      enum: ["collect", "prepaid"],
      nullable: true,
    });
  });
  it("converts nested objects and arrays without additionalProperties", () => {
    const converted = toGeminiSchema({
      type: "object",
      additionalProperties: false,
      properties: {
        doc_number: { type: ["string", "null"] },
        items: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            properties: { ncm: { type: ["string", "null"] }, quantity: { type: ["number", "null"] } },
            required: ["ncm", "quantity"],
          },
        },
      },
      required: ["doc_number", "items"],
    });
    expect(converted).toEqual({
      type: "OBJECT",
      properties: {
        doc_number: { type: "STRING", nullable: true },
        items: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: { ncm: { type: "STRING", nullable: true }, quantity: { type: "NUMBER", nullable: true } },
            required: ["ncm", "quantity"],
          },
        },
      },
      required: ["doc_number", "items"],
    });
    expect(JSON.stringify(converted)).not.toContain("additionalProperties");
  });
});
