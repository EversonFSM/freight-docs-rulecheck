import { createFileRoute } from "@tanstack/react-router";
import { Workspace } from "@/components/Workspace";

export const Route = createFileRoute("/exportacao")({
  head: () => ({ meta: [{ title: "Exportação — ComexAI" }, { name: "description", content: "Conferência de documentos rodoviários de Exportação e elaboração ou auditoria do CRT." }] }),
  component: () => <Workspace flow="export" />,
});
