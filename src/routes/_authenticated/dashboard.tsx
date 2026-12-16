import { createFileRoute } from "@tanstack/react-router";
import { FinanceOverview } from "@/components/app/FinanceOverview";
import { DashboardModules } from "@/components/app/DashboardModules";
import { SalesProfitChart, UpcomingDeadlines } from "@/components/app/DashboardExtras";
export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Edgy Outfit" },
      { name: "description", content: "Dashboard for Edgy Outfit financial management." },
      { property: "og:title", content: "Dashboard — Edgy Outfit" },
      { property: "og:description", content: "Dashboard for Edgy Outfit financial management." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});
function Page() {
  return (
    <div className="space-y-8">
      <DashboardModules />
      <div className="grid gap-4 md:grid-cols-2">
        <SalesProfitChart />
        <UpcomingDeadlines />
      </div>
      <FinanceOverview />
    </div>
  );
}
