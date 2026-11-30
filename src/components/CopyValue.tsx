import { useEffect, useRef, useState } from "react";
import { Check, ClipboardCopy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

/** Copies only the field value, never its heading or audit justification. */
export function CopyValue({ value, field, className = "" }: { value: string; field: string; className?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [state, setState] = useState<"idle" | "copied" | "error">("idle");
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const resize = () => {
      element.style.height = "auto";
      element.style.height = `${element.scrollHeight}px`;
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => observer.disconnect();
  }, [value]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const copy = async () => {
    let success = false;
    try {
      await navigator.clipboard.writeText(value);
      success = true;
    } catch {
      const element = ref.current;
      if (element) {
        element.focus();
        element.select();
        try { success = document.execCommand("copy"); } catch { /* Manual selection remains available. */ }
      }
    }
    setState(success ? "copied" : "error");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2500);
  };

  return (
    <div className="min-w-0">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Sugerido</span>
        <Button type="button" variant="ghost" size="icon" className="no-print h-8 w-8 shrink-0 text-primary" onClick={copy} disabled={!value.trim() || value.trim() === "—"} aria-label={`Copiar sugerido · ${field}`} title={state === "copied" ? "Copiado!" : "Copiar valor sugerido"}>
          {state === "copied" ? <Check /> : <ClipboardCopy />}
        </Button>
      </div>
      <Textarea ref={ref} readOnly value={value} rows={1} aria-label={`Sugerido · ${field}`} onFocus={(event) => event.currentTarget.select()} className={`no-print min-h-9 resize-none overflow-hidden border-0 px-0 py-1 text-sm shadow-none ${className}`} />
      <div className={`hidden whitespace-pre-wrap break-words print:block ${className}`}>{value}</div>
      <span role="status" className={state === "error" ? "no-print text-xs text-destructive" : "sr-only"}>
        {state === "copied" ? "Valor sugerido copiado." : state === "error" ? "Não foi possível copiar. Selecione o texto e copie manualmente." : ""}
      </span>
    </div>
  );
}