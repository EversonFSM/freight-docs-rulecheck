import { createFileRoute } from "@tanstack/react-router";
import { Workspace } from "@/components/Workspace";

export const Route = createFileRoute("/importacao")({
  head: () => ({ meta: [{ title: "Importação — ComexAI" }, { name: "description", content: "Conferência de documentos rodoviários de Importação e elaboração ou auditoria do CRT." }, { property: "og:title", content: "Importação — ComexAI" }, { property: "og:description", content: "Conferência de documentos rodoviários de Importação e elaboração ou auditoria do CRT." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: () => <Workspace flow="import" />,
});
