import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { Printer, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

type ReportHeaderProps = {
  title: string;
  crtNumber: string;
  status: string;
  onReset: () => void;
  demo?: boolean;
};

export function ReportHeader({ title, crtNumber, status, onReset, demo = false }: ReportHeaderProps) {
  const [issuedAt, setIssuedAt] = useState<Date | null>(null);
  useEffect(() => {
    setIssuedAt(new Date());
    const beforePrint = () => flushSync(() => setIssuedAt(new Date()));
    window.addEventListener("beforeprint", beforePrint);
    return () => window.removeEventListener("beforeprint", beforePrint);
  }, []);

  return (
    <>
      <div className="report-toolbar mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-xs uppercase tracking-widest text-primary">Resultado da conferência{demo ? " · demonstração" : " · dados extraídos por IA"}</p>
          <h2 className="break-words text-2xl font-extrabold">{title}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => window.print()} size="lg"><Printer /> Exportar Laudo em PDF</Button>
          <Button onClick={onReset} variant="outline"><RotateCcw /> Nova conferência</Button>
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