import { createFileRoute } from "@tanstack/react-router";
import { RecordsPage } from "@/components/app/RecordsPage";
import { useWalletColumns } from "@/components/app/FinanceColumns";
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
function Page() {
  const computed = useWalletColumns();
  return (
    <RecordsPage
      table="wallets"
      title="Cash & Accounts"
      subtitle="Balance = starting balance + money in − money out + correction."
      fields={[
        { key: "name", label: "Wallet", type: "text", required: true },
        { key: "sort", label: "Sort order", type: "number", hideInTable: true },
        { key: "starting_balance", label: "Starting balance (BDT)", type: "number" },
        { key: "correction", label: "Correction (BDT)", type: "number" },
      ]}
      computed={computed}
      totals={[{ key: "Balance", label: "Total cash", money: true }]}
      defaults={{ sort: 0, starting_balance: 0, correction: 0 }}
    />
  );
}
