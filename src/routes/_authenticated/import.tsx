import { createFileRoute } from "@tanstack/react-router";
import { ImportPage } from "@/components/v3/ToolPages";

export const Route = createFileRoute("/_authenticated/import")({
  head: () => ({ meta: [{ title: "Excel Import — Edgy Outfit" }] }),
  component: () => <ImportPage />,
});
