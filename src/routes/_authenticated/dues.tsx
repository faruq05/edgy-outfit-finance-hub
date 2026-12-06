import { createFileRoute } from "@tanstack/react-router";
import { RecordsPage } from "@/components/app/RecordsPage";
export const Route = createFileRoute("/_authenticated/dues")({
  head: () => ({ meta: [
    { title: "Dues — Edgy Outfit" },
    { name: "description", content: "Dues for Edgy Outfit financial management." },
    { property: "og:title", content: "Dues — Edgy Outfit" },
    { property: "og:description", content: "Dues for Edgy Outfit financial management." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: Page,
});
function Page() { return (<RecordsPage table="dues" title="Dues" fields={[{"key": "due_created", "label": "Date", "type": "date", "required": true}, {"key": "person", "label": "Person", "type": "text", "required": true}, {"key": "due_type", "label": "Type", "type": "select", "options": ["Receivable", "Payable"], "required": true}, {"key": "reason", "label": "Reason", "type": "text"}, {"key": "amount", "label": "Amount (BDT)", "type": "number", "required": true}, {"key": "money_moved", "label": "Money moved at start", "type": "bool"}, {"key": "wallet", "label": "Wallet", "type": "text"}, {"key": "settled", "label": "Settled (BDT)", "type": "number"}, {"key": "due_date", "label": "Due date", "type": "date"}]} defaults={{"due_type": "Receivable", "amount": 0, "money_moved": false, "settled": 0}} />); }
