import { useState } from "react";
import { Settings2, ChevronDown, RotateCcw } from "lucide-react";
import {
  DEFAULT_RULES, EXPECTATION_LABEL, INCOTERMS_2020, saveRules, useIncotermRules, type FreightExpectation,
} from "@/lib/incoterm-rules";

export function AuditRules() {
  const rules = useIncotermRules();
  const [open, setOpen] = useState(false);
  const set = (inc: string, v: FreightExpectation) => saveRules({ ...rules, [inc]: v });
  return (
    <div className="mt-6 rounded-lg border bg-card">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 px-5 py-3 text-left">
        <Settings2 className="h-4 w-4 text-primary" />
        <span className="font-bold">Regras de Auditoria</span>
        <span className="text-xs text-muted-foreground">Matriz Incoterms 2020 × Campos 15, 19 e 22 do CRT</span>
        <ChevronDown className={`ml-auto h-4 w-4 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="border-t px-5 py-4">
          <p className="mb-3 text-xs text-muted-foreground">
            Defina a forma de frete esperada no CRT para cada Incoterm. Divergências entre o Incoterm e o frete do CRT geram <b>Alerta</b> (verificar contrato de frete), nunca erro crítico. As regras ficam salvas neste navegador.
          </p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {INCOTERMS_2020.map((inc) => (
              <label key={inc} className="flex items-center gap-3 rounded-md border p-2 text-sm">
                <span className="w-12 font-mono font-semibold">{inc}</span>
                <select value={rules[inc]} onChange={(e) => set(inc, e.target.value as FreightExpectation)} className="flex-1 rounded border bg-background px-2 py-1 text-xs">
                  {(Object.keys(EXPECTATION_LABEL) as FreightExpectation[]).map((k) => <option key={k} value={k}>{EXPECTATION_LABEL[k]}</option>)}
                </select>
              </label>
            ))}
          </div>
          <button onClick={() => saveRules(DEFAULT_RULES)} className="mt-3 inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs hover:bg-muted">
            <RotateCcw className="h-3.5 w-3.5" /> Restaurar padrão ICC
          </button>
        </div>
      )}
    </div>
  );
}
