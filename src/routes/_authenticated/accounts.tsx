import { createFileRoute } from "@tanstack/react-router";
import { RecordsPage } from "@/components/app/RecordsPage";
import { CashAccountsPanel } from "@/components/app/FundTransfer";
export const Route = createFileRoute("/_authenticated/accounts")({
  head: () => ({
    meta: [
      { title: "Cash & Accounts — Edgy Outfit" },
      { name: "description", content: "Cash & Accounts for Edgy Outfit financial management." },
      { property: "og:title", content: "Cash & Accounts — Edgy Outfit" },
      {
        property: "og:description",
        content: "Cash & Accounts for Edgy Outfit financial management.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});
function Page() {
  return (
    <div className="space-y-6">
      <CashAccountsPanel />
      <RecordsPage
        table="wallets"
        title="Wallet list"
        subtitle="The wallets you can pay from or receive into. Balances above come from the ledger, so every sale, purchase, expense, payment and transfer is included."
        fields={[
          { key: "name", label: "Wallet", type: "text", required: true },
          { key: "sort", label: "Sort order", type: "number", hideInTable: true },
          { key: "starting_balance", label: "Starting balance (BDT)", type: "number" },
          { key: "correction", label: "Correction (BDT)", type: "number" },
        ]}
        defaults={{ sort: 0, starting_balance: 0, correction: 0 }}
      />
    </div>
  );
}
