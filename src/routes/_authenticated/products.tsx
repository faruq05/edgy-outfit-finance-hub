import { createFileRoute } from "@tanstack/react-router";
import { RecordsPage } from "@/components/app/RecordsPage";
import { BreakEvenReportButton } from "@/components/app/BreakEvenReport";
import { useProductColumns } from "@/components/app/FinanceColumns";
export const Route = createFileRoute("/_authenticated/products")({
  head: () => ({
    meta: [
      { title: "Products — Edgy Outfit" },
      { name: "description", content: "Products for Edgy Outfit financial management." },
      { property: "og:title", content: "Products — Edgy Outfit" },
      { property: "og:description", content: "Products for Edgy Outfit financial management." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});
function Page() {
  const computed = useProductColumns();
  return (
    <RecordsPage
      table="products"
      title="Products"
      subtitle="Totals come from inventory purchases and delivered orders. Break-even compares sales with total purchase cost; profit after break-even excludes delivery, packaging, ads and other expenses, so it is not net profit."
      fields={[
        { key: "image_path", label: "Image", type: "image" },
        { key: "name", label: "Product name", type: "text", required: true },
        { key: "sku", label: "SKU", type: "text" },
        { key: "category", label: "Category", type: "text" },
        { key: "usual_price", label: "Selling price (BDT)", type: "number" },
        {
          key: "old_cost",
          label: "Old stock cost per piece (BDT)",
          type: "number",
          hideInTable: true,
        },
        {
          key: "earlier_investment",
          label: "Earlier investment (BDT)",
          type: "number",
          hideInTable: true,
        },
      ]}
      computed={computed}
      extra={<BreakEvenReportButton />}
      defaultSort={{ col: "category", dir: 1 }}
      defaults={{ usual_price: 0, old_cost: 0, earlier_investment: 0 }}
    />
  );
}
