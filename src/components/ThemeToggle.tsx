import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { applyTheme, readStoredTheme, resolveTheme, THEME_KEY, type Theme } from "@/lib/theme";

/**
 * Header control that switches between light and dark, keeps the choice in the
 * browser and follows the system while no choice exists yet.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const current = () => resolveTheme(readStoredTheme(), mq.matches);
    setTheme(current());
    // While nothing is stored, the system preference keeps steering the page.
    const onSystem = () => {
      if (readStoredTheme()) return;
      applyTheme(current());
      setTheme(current());
    };
    // The printed laudo is always on white paper, whatever the screen theme is.
    const beforePrint = () => applyTheme("light");
    const afterPrint = () => applyTheme(current());
    mq.addEventListener("change", onSystem);
    window.addEventListener("beforeprint", beforePrint);
    window.addEventListener("afterprint", afterPrint);
    return () => {
      mq.removeEventListener("change", onSystem);
      window.removeEventListener("beforeprint", beforePrint);
      window.removeEventListener("afterprint", afterPrint);
    };
  }, []);

  const dark = theme === "dark";
  const toggle = () => {
    const next: Theme = dark ? "light" : "dark";
    try {
      window.localStorage.setItem(THEME_KEY, next);
    } catch {
      /* no storage available: the switch still works for this session */
    }
    applyTheme(next);
    setTheme(next);
  };

  return (
    <Button
      type="button"
      onClick={toggle}
      variant="ghost"
      size="icon"
      aria-label={dark ? "Ativar modo claro" : "Ativar modo escuro"}
      aria-pressed={dark}
      title={dark ? "Modo claro" : "Modo escuro"}
      className={cn(
        "border border-navy-foreground/25 text-navy-foreground hover:bg-navy-foreground/12 hover:text-navy-foreground",
        className,
      )}
    >
      {/* Icon visibility is CSS-driven, so it matches the theme already applied to <html>. */}
      <Sun className="hidden dark:block" />
      <Moon className="block dark:hidden" />
    </Button>
  );
}
