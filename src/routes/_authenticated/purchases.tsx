import { createFileRoute } from "@tanstack/react-router";
import { RecordsPage } from "@/components/app/RecordsPage";
import type { Field } from "@/components/app/CrudPage";
import { useTable } from "@/lib/data";
const purchaseFields: Field[] = [
  { key: "purchase_date", label: "Date", type: "date", required: true },
  { key: "item", label: "Item", type: "text", required: true },
  { key: "qty", label: "Quantity", type: "number", required: true },
  { key: "rate", label: "Rate (BDT)", type: "number", required: true },
  { key: "paid_from", label: "Paid from", type: "text" },
  { key: "note", label: "Note", type: "text" },
];
export const Route = createFileRoute("/_authenticated/purchases")({
  head: () => ({
    meta: [
      { title: "Purchases — Edgy Outfit" },
      { name: "description", content: "Purchases for Edgy Outfit financial management." },
      { property: "og:title", content: "Purchases — Edgy Outfit" },
      { property: "og:description", content: "Purchases for Edgy Outfit financial management." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});
function Page() {
  const products = useTable("products");
  return (
    <div className="space-y-10">
      <RecordsPage
        table="inventory_purchases"
        title="Inventory purchases"
        subtitle="Add the product on the Products page first; each purchase raises that product's stock and average cost."
        fields={[
          { key: "purchase_date", label: "Date", type: "date", required: true },
          {
            key: "product_name",
            label: "Product",
            type: "text",
            required: true,
            autofill: (name) => ({
              product_id: products.data?.find((p) => p.name === name)?.id ?? null,
            }),
          },
          { key: "product_id", label: "Product ID", type: "text", hidden: true },
          { key: "pieces", label: "Pieces", type: "number", required: true },
          { key: "amount", label: "Amount (BDT)", type: "number", required: true },
          { key: "paid_from", label: "Paid from", type: "text" },
          { key: "note", label: "Note", type: "text" },
        ]}
        defaults={{ pieces: 0, amount: 0 }}
        dateKey="purchase_date"
        optionSources={{ product_name: "products", paid_from: "wallets" }}
      />
      <RecordsPage
        table="accessory_purchases"
        title="Accessories"
        fields={purchaseFields}
        defaults={{ qty: 0, rate: 0 }}
        dateKey="purchase_date"
        optionSources={{ paid_from: "wallets" }}
      />
      <RecordsPage
        table="asset_purchases"
        title="Assets"
        fields={purchaseFields}
        defaults={{ qty: 0, rate: 0 }}
        dateKey="purchase_date"
        optionSources={{ paid_from: "wallets" }}
      />
    </div>
  );
}
