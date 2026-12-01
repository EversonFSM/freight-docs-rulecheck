import { createFileRoute } from "@tanstack/react-router";
import { Workspace } from "@/components/Workspace";

export const Route = createFileRoute("/exportacao")({
  head: () => ({ meta: [{ title: "Exportação — ComexAI" }, { name: "description", content: "Conferência de documentos rodoviários de Exportação e elaboração ou auditoria do CRT." }, { property: "og:title", content: "Exportação — ComexAI" }, { property: "og:description", content: "Conferência de documentos rodoviários de Exportação e elaboração ou auditoria do CRT." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => <Workspace flow="export" />,
});
