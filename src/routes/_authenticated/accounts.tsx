import { createFileRoute } from "@tanstack/react-router";
import { RecordsPage } from "@/components/app/RecordsPage";
export const Route = createFileRoute("/_authenticated/accounts")({
  head: () => ({ meta: [
    { title: "Cash & Accounts — Edgy Outfit" },
    { name: "description", content: "Cash & Accounts for Edgy Outfit financial management." },
    { property: "og:title", content: "Cash & Accounts — Edgy Outfit" },
    { property: "og:description", content: "Cash & Accounts for Edgy Outfit financial management." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: Page,
});
function Page() { return (<RecordsPage table="wallets" title="Cash & Accounts" fields={[{"key": "name", "label": "Wallet", "type": "text", "required": true}, {"key": "sort", "label": "Sort order", "type": "number"}, {"key": "starting_balance", "label": "Starting balance (BDT)", "type": "number"}, {"key": "correction", "label": "Correction (BDT)", "type": "number"}]} defaults={{"sort": 0, "starting_balance": 0, "correction": 0}} />); }
