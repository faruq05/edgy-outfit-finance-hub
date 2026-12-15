import { createFileRoute } from "@tanstack/react-router";
import { FinanceOverview } from "@/components/app/FinanceOverview";
import { LedgerReports } from "@/components/app/LedgerReports";
import { OperationsReports } from "@/components/app/OperationsReports";
export const Route = createFileRoute("/_authenticated/reports")({
  head: () => ({
    meta: [
      { title: "Reports — Edgy Outfit" },
      { name: "description", content: "Reports for Edgy Outfit financial management." },
      { property: "og:title", content: "Reports — Edgy Outfit" },
      { property: "og:description", content: "Reports for Edgy Outfit financial management." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});
function Page() {
  return (
    <div className="space-y-8">
      <LedgerReports />
      <OperationsReports />
      <FinanceOverview reports />
    </div>
  );
}
