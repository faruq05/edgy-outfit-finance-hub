import { createFileRoute } from "@tanstack/react-router";
import { RecordsPage } from "@/components/app/RecordsPage";
import type { Field } from "@/components/app/CrudPage";
import { useFinance, useTable } from "@/lib/data";
import { purchaseEditProblem } from "@/lib/breakeven";
import { supabase } from "@/integrations/supabase/client";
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
  const finance = useFinance();

  // A purchase for a SKU or name that is not in the list creates the product; a known SKU or name reuses it.
  const beforeSave = async (values: Record<string, unknown>) => {
    const { new_product_name, new_sku, ...rest } = values;
    const name = String(new_product_name ?? "").trim();
    if (!name) return rest;
    const sku = String(new_sku ?? "").trim() || null;
    const found = products.data?.find(
      (p) => (sku !== null && p.sku?.toLowerCase() === sku.toLowerCase()) || p.name.toLowerCase() === name.toLowerCase(),
    );
    if (found) return { ...rest, product_name: found.name, product_id: found.id };
    const { data, error } = await supabase
      .from("products")
      .insert({ name, sku, usual_price: 0, old_cost: 0, earlier_investment: 0 })
      .select("id, name")
      .single();
    if (error) throw new Error(`Could not create the product: ${error.message}`);
    return { ...rest, product_name: data.name, product_id: data.id };
  };

  return (
    <div className="space-y-10">
      <RecordsPage
        table="inventory_purchases"
        warnings={["inventory", "credit", "deleting"]}
        title="Inventory purchases"
        subtitle="Pick an existing product, or type a new name (and SKU) to create it. A SKU or name that already exists is reused, never duplicated."
        fields={[
          { key: "purchase_date", label: "Date", type: "date", required: true },
          {
            key: "product_name",
            label: "Product",
            type: "text",
            autofill: (name) => ({
              product_id: products.data?.find((p) => p.name === name)?.id ?? null,
            }),
          },
          { key: "new_product_name", label: "New product name (if not in the list)", type: "text", transient: true },
          { key: "new_sku", label: "SKU for the new product", type: "text", transient: true },
          { key: "product_id", label: "Product ID", type: "text", hidden: true },
          { key: "pieces", label: "Pieces", type: "number", required: true },
          { key: "amount", label: "Total cost (BDT)", type: "number", required: true },
          { key: "paid_from", label: "Paid from", type: "text" },
          { key: "note", label: "Note", type: "text" },
        ]}
        defaults={{ pieces: 0, amount: 0 }}
        totals={[
          { key: "pieces" },
          { key: "amount", label: "Total cost", money: true },
        ]}
        dateKey="purchase_date"
        archive={{ dateKey: "purchase_date", label: "purchases" }}
        optionSources={{ product_name: "products", paid_from: "wallets" }}
        beforeSave={beforeSave}
        validate={(v, id) =>
          (finance.data &&
            purchaseEditProblem(finance.data, {
              id,
              product_name: String(v["product_name"] ?? ""),
              product_id: (v["product_id"] as string | null) ?? null,
              pieces: Number(v["pieces"] ?? 0),
            })) ||
          (!v["product_name"] && !String(v["new_product_name"] ?? "").trim()
            ? "Choose a product or enter a new product name."
            : Number(v["pieces"] ?? 0) <= 0
              ? "Pieces must be greater than zero."
              : null)
        }
      />
      <RecordsPage
        table="accessory_purchases"
        warnings={["credit", "deleting"]}
        title="Accessories"
        fields={purchaseFields}
        defaults={{ qty: 0, rate: 0 }}
        dateKey="purchase_date"
        archive={{ dateKey: "purchase_date", label: "purchases" }}
        optionSources={{ paid_from: "wallets" }}
      />
      <RecordsPage
        table="asset_purchases"
        warnings={["credit", "deleting"]}
        title="Assets"
        fields={purchaseFields}
        defaults={{ qty: 0, rate: 0 }}
        dateKey="purchase_date"
        archive={{ dateKey: "purchase_date", label: "purchases" }}
        optionSources={{ paid_from: "wallets" }}
      />
    </div>
  );
}
