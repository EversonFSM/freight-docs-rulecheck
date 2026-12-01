import logo from "@/assets/comexai_logo.png.asset.json";
import { Link } from "@tanstack/react-router";
import { ThemeToggle } from "@/components/ThemeToggle";

export function AppHeader({ back = false }: { back?: boolean }) {
  return (
    <header className="bg-navy text-navy-foreground">
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-6 py-4">
        <Link to="/" className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-card p-1 shadow-sm"><img src={logo.url} alt="ComexAI" className="h-full w-auto object-contain" /></div>
          <span className="font-display text-lg font-extrabold">Comex<span className="text-brand-tint">AI</span></span>
        </Link>
        <span className="ml-3 hidden rounded border border-navy-foreground/20 px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider opacity-80 sm:inline">Modal Rodoviário</span>
        {back && <Link to="/" className="ml-auto text-sm opacity-80 hover:opacity-100">← Início</Link>}
        <ThemeToggle className={back ? "" : "ml-auto"} />
      </div>
    </header>
  );
}
