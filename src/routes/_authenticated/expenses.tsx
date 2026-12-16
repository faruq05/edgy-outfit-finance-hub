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
    <div className="space-y-10">
      <ExpensePage />
      <section className="space-y-4 border-t border-border pt-8">
        <div>
          <h2 className="text-lg font-semibold">Expense categories</h2>
          <p className="text-sm text-muted-foreground">The list you pick from when adding an expense.</p>
        </div>
        <RecordsPage
          table="expense_categories"
          title="Expense categories"
          fields={[
            { key: "name", label: "Category", type: "text", required: true },
            { key: "sort", label: "Sort order", type: "number", required: true },
          ]}
          defaults={{ sort: 0 }}
        />
      </section>
    </div>
  );
}

function ExpensePage() {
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
