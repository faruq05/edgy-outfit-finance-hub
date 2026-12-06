import { createFileRoute } from "@tanstack/react-router";
import { RecordsPage } from "@/components/app/RecordsPage";
export const Route = createFileRoute("/_authenticated/shareholders")({
  head: () => ({ meta: [
    { title: "Shareholders — Edgy Outfit" },
    { name: "description", content: "Shareholders for Edgy Outfit financial management." },
    { property: "og:title", content: "Shareholders — Edgy Outfit" },
    { property: "og:description", content: "Shareholders for Edgy Outfit financial management." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: Page,
});
function Page() { return (<RecordsPage table="shareholders" title="Shareholders" fields={[{"key": "name", "label": "Name", "type": "text", "required": true}, {"key": "initial_investment", "label": "Initial investment (BDT)", "type": "number"}, {"key": "share_pct", "label": "Share (%)", "type": "number"}]} defaults={{"initial_investment": 0, "share_pct": 0}} />); }
