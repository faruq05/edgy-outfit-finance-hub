import { createFileRoute } from "@tanstack/react-router";
import { ReportsPage } from "@/components/v3/CompanyPages";

export const Route = createFileRoute("/_authenticated/reports")({
  head: () => ({ meta: [{ title: "Reports — Edgy Outfit" }] }),
  component: () => <ReportsPage />,
});
