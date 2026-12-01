import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, PlaneLanding, PlaneTakeoff, ShieldCheck, Truck } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "ComexAI — Auditoria de Documentos Rodoviários" },
      { name: "description", content: "Conferência de documentos de exportação e importação rodoviária e cruzamento CRT x MIC." },
      { property: "og:title", content: "ComexAI — Auditoria de Documentos Rodoviários" },
      { property: "og:description", content: "Conferência inteligente de documentos de comércio exterior no modal rodoviário." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Hub,
});

const FLOWS = [
  { to: "/exportacao", icon: PlaneTakeoff, title: "Exportação", docs: "Fatura · Packing List · NF-e · DU-E · CRT", desc: "Elaborar o Draft do CRT ou auditar o CRT emitido." },
  { to: "/importacao", icon: PlaneLanding, title: "Importação", docs: "Fatura · Packing List · Permiso · CRT · MIC", desc: "Conferir os documentos do exterior e emitir ou auditar o CRT." },
  { to: "/crt-mic", icon: Truck, title: "Cruzamento CRT x MIC", docs: "CRT · MIC / MIC-DTA", desc: "Espelhamento final antes da viagem, sem os demais documentos." },
] as const;

function Hub() {
  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto max-w-7xl px-6 py-10">
        <h1 className="max-w-2xl text-3xl font-extrabold tracking-tight md:text-4xl">O que você vai conferir hoje?</h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">Escolha o fluxo. Cada um mostra apenas os documentos que ele usa.</p>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {FLOWS.map((f) => (
            <Link key={f.to} to={f.to} className="group flex flex-col rounded-lg border bg-card p-5 transition hover:border-primary hover:shadow-md">
              <f.icon className="h-7 w-7 text-brand-tint" />
              <h2 className="mt-3 text-lg font-bold">{f.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{f.desc}</p>
              <p className="mt-3 font-mono text-[11px] text-muted-foreground">{f.docs}</p>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-primary">Abrir <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" /></span>
            </Link>
          ))}
        </div>
        <div className="mt-8 flex items-start gap-3 rounded-lg border border-l-4 border-l-brand-tint bg-card p-4 text-sm text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-brand-tint" />
          <p><b className="text-foreground">Privacidade:</b> os arquivos são processados apenas em memória, sem gravação.</p>
        </div>
      </main>
    </div>
  );
}
