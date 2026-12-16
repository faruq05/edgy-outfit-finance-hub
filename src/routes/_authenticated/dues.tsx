import { createFileRoute } from "@tanstack/react-router";
import { RecordsPage } from "@/components/app/RecordsPage";
import { DuePayButton } from "@/components/app/RowActions";
import { useDueColumns } from "@/components/app/FinanceColumns";
import { ReceivablesPayablesSummary } from "@/components/app/ReceivablesPayables";
export const Route = createFileRoute("/_authenticated/dues")({
  head: () => ({ meta: [
    { title: "Receivables & Payables — Edgy Outfit" },
    { name: "description", content: "Receivables and payables for Edgy Outfit." },
    { property: "og:title", content: "Receivables & Payables — Edgy Outfit" },
    { property: "og:description", content: "Receivables and payables for Edgy Outfit." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: Page,
});
function Page() {
  const computed = useDueColumns();
  return (
    <div className="space-y-6">
    <ReceivablesPayablesSummary />
    <RecordsPage
      table="dues"
        warnings={["credit", "deleting"]}
      title="Manual receivables & payables (loans, advances, old balances)"
      subtitle="For money lent or borrowed outside orders and purchases. Orders, credit purchases and unpaid expenses appear above by themselves, so do not add them here again. Record part payments by raising the settled amount."
      fields={[
        { key: "due_created", label: "Date", type: "date", required: true },
        { key: "person", label: "Person", type: "text", required: true },
        { key: "due_type", label: "Type", type: "select", options: ["Receivable", "Payable"], required: true },
        { key: "reason", label: "Reason", type: "text" },
        { key: "amount", label: "Amount (BDT)", type: "number", required: true },
        { key: "money_moved", label: "Money moved at start", type: "bool" },
        { key: "wallet", label: "Wallet", type: "text" },
        { key: "settled", label: "Settled (BDT)", type: "number" },
        { key: "due_date", label: "Due date", type: "date" },
      ]}
      computed={computed}
      rowActions={(row) => <DuePayButton row={row} />}
      totals={[
        { key: "amount", money: true },
        { key: "Balance", label: "Still to settle", money: true },
      ]}
      filterKey="due_type"
      dateKey="due_created"
      optionSources={{ wallet: "wallets" }}
      defaults={{ due_type: "Receivable", amount: 0, money_moved: false, settled: 0 }}
    />
    </div>
  );
}
