import { describe, expect, it } from "vitest";
import { applyTheme, resolveTheme, THEME_BOOTSTRAP_SCRIPT, THEME_KEY } from "@/lib/theme";

describe("resolveTheme", () => {
  it("keeps the stored choice over the system preference", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  it("follows the system preference when nothing valid is stored", () => {
    expect(resolveTheme(null, true)).toBe("dark");
    expect(resolveTheme(null, false)).toBe("light");
    expect(resolveTheme("", true)).toBe("dark");
    expect(resolveTheme("blue", false)).toBe("light");
  });
});

describe("applyTheme", () => {
  it("toggles the dark class and the color scheme on <html>", () => {
    applyTheme("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe("dark");
    applyTheme("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.documentElement.style.colorScheme).toBe("light");
  });
});

describe("THEME_BOOTSTRAP_SCRIPT", () => {
  it("reads the same key the toggle writes and applies the same class", () => {
    expect(THEME_BOOTSTRAP_SCRIPT).toContain(THEME_KEY);
    expect(THEME_BOOTSTRAP_SCRIPT).toContain('classList.toggle("dark"');
  });
});
