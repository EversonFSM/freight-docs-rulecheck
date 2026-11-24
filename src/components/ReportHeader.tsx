import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { Printer, RotateCcw, Building2, MapPin, Truck } from "lucide-react";
import { Button } from "@/components/ui/button";

type ReportHeaderProps = {
  title: string;
  crtNumber: string;
  status: string;
  onReset: () => void;
  demo?: boolean;
  exporter?: string | null | undefined;
  importer?: string | null | undefined;
  origin?: string | null | undefined;
  destination?: string | null | undefined;
  modal?: string;
};

export function ReportHeader({ title, crtNumber, status, onReset, demo = false, exporter, importer, origin, destination, modal = "Rodoviário internacional" }: ReportHeaderProps) {
  const [issuedAt, setIssuedAt] = useState<Date | null>(null);
  useEffect(() => {
    setIssuedAt(new Date());
    const beforePrint = () => flushSync(() => setIssuedAt(new Date()));
    window.addEventListener("beforeprint", beforePrint);
    return () => window.removeEventListener("beforeprint", beforePrint);
  }, []);

  return (
    <>
      <div className="report-toolbar mb-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">Conferência{demo ? " · demonstração" : ""} · CRT {crtNumber}</p>
            <h2 className="text-2xl font-extrabold">Laudo do embarque: <span className={status === "Aprovado" ? "text-success" : status === "Divergência" ? "text-destructive" : "text-warning-foreground"}>{status}</span></h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => window.print()}><Printer /> Exportar PDF</Button>
            <Button onClick={onReset} variant="outline"><RotateCcw /> Nova conferência</Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          {(origin || destination) && <span className="inline-flex items-center gap-1 rounded-full border bg-card px-2.5 py-1 font-medium"><MapPin className="h-3 w-3 text-primary" />{origin || "Origem —"} → {destination || "Destino —"}</span>}
          <span className="inline-flex items-center gap-1 rounded-full border bg-card px-2.5 py-1 font-medium"><Truck className="h-3 w-3 text-primary" />{modal}</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {([["Exportador", exporter], ["Importador", importer]] as const).map(([l, v]) => (
            <div key={l} className="rounded-lg border bg-card p-4">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground"><Building2 className="h-3.5 w-3.5" />{l}</div>
              <div className="mt-1 break-words font-semibold">{v || "Não identificado"}</div>
            </div>
          ))}
        </div>
      </div>
      <header className="report-print-header">
        <p className="report-brand">ComexAI · Modal rodoviário internacional</p>
        <h1>Laudo de Auditoria Aduaneira</h1>
        <p className="report-subject">{title}</p>
        <dl className="report-identification">
          <div><dt>CRT nº</dt><dd>{crtNumber}</dd></div>
          <div><dt>Status geral</dt><dd>{status}</dd></div>
          <div><dt>Data de emissão</dt><dd>{issuedAt?.toLocaleDateString("pt-BR") ?? "—"}</dd></div>
          <div><dt>Hora de emissão</dt><dd>{issuedAt ? `${issuedAt.toLocaleTimeString("pt-BR")} (${Intl.DateTimeFormat().resolvedOptions().timeZone})` : "—"}</dd></div>
        </dl>
        {demo && <p className="report-demo">Demonstração — caso Apex Tool Group; não corresponde a uma conferência de arquivos enviados.</p>}
      </header>
    </>
  );
}