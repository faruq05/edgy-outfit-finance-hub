import { createFileRoute } from "@tanstack/react-router";
import { DashboardPage } from "@/components/v3/CompanyPages";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard — Edgy Outfit" }] }),
  component: () => <DashboardPage />,
});
