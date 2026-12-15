import { createFileRoute } from "@tanstack/react-router";
import { RecordsPage } from "@/components/app/RecordsPage";
export const Route = createFileRoute("/_authenticated/expenses")({
  head: () => ({ meta: [
    { title: "Expenses — Edgy Outfit" },
    { name: "description", content: "Expenses for Edgy Outfit financial management." },
    { property: "og:title", content: "Expenses — Edgy Outfit" },
    { property: "og:description", content: "Expenses for Edgy Outfit financial management." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: Page,
});
function Page() {
  return (
    <RecordsPage
      table="expenses"
        warnings={["deleting", "checkBeforeSaving"]}
      title="Expenses"
      fields={[
        { key: "expense_date", label: "Date", type: "date", required: true },
        { key: "category", label: "Category", type: "text", required: true },
        { key: "description", label: "Description", type: "textarea" },
        { key: "amount", label: "Amount (BDT)", type: "number", required: true },
        { key: "paid_from", label: "Paid from", type: "text" },
      ]}
      totals={[{ key: "amount", label: "Total spent", money: true }]}
      filterKey="category"
      dateKey="expense_date"
      optionSources={{ category: "expense_categories", paid_from: "wallets" }}
      defaults={{ amount: 0 }}
    />
  );
}
