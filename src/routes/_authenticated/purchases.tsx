import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { RecordsPage } from "@/components/app/RecordsPage";
import { Chip } from "@/components/app/CrudPage";
import type { Field } from "@/components/app/CrudPage";
import { useFinance, useTable } from "@/lib/data";
import { useSupplyStock } from "@/lib/stock";
import { purchaseEditProblem } from "@/lib/breakeven";
import { supabase } from "@/integrations/supabase/client";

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

type Kind = "inventory" | "accessories" | "asset";
const TABS: { key: Kind; label: string }[] = [
  { key: "inventory", label: "Inventory Purchase" },
  { key: "accessories", label: "Accessories / Supplies Purchase" },
  { key: "asset", label: "Asset Purchase" },
];

const money = (n: unknown) => Math.round(Number(n || 0) * 100) / 100;
/**
 * Listed here: new purchases and old stock added through this form (kind "increase"). Neither opening stock nor
 * Adjust stock rows are listed; old stock never uses cash.
 */
const realPurchase = (r: Record<string, unknown>) =>
  !r["kind"] || r["kind"] === "purchase" || r["kind"] === "increase";
/** New = bought now (cash or credit). Old = already owned: added to stock, no cash, no payable. */
const stockTypeField: Field = {
  key: "kind",
  label: "Stock type",
  type: "select",
  options: ["purchase", "increase"],
  optionLabels: {
    purchase: "New (bought now, uses cash or credit)",
    increase: "Old (already owned, no cash effect)",
  },
  required: true,
};
const noCashForOld = (values: Record<string, unknown>) =>
  values["kind"] === "increase" ? { ...values, paid_from: null } : values;
const PAY_HELP = "Paid from (leave empty if bought on credit: it becomes a payable)";

function Page() {
  const [tab, setTab] = useState<Kind>("inventory");
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Purchase type">
        {TABS.map((t) => (
          <Chip key={t.key} active={tab === t.key} onClick={() => setTab(t.key)}>
            {t.label}
          </Chip>
        ))}
      </div>
      {tab === "inventory" ? (
        <InventoryPurchases />
      ) : tab === "accessories" ? (
        <AccessoryPurchases />
      ) : (
        <AssetPurchases />
      )}
    </div>
  );
}

function InventoryPurchases() {
  const products = useTable("products");
  const finance = useFinance();

  // A purchase for a SKU or name that is not in the list creates the product; a known SKU or name reuses it.
  const beforeSave = async (input: Record<string, unknown>) => {
    const { new_product_name, new_sku, ...rest } = noCashForOld(input);
    const name = String(new_product_name ?? "").trim();
    if (!name) return rest;
    const sku = String(new_sku ?? "").trim() || null;
    const found = products.data?.find(
      (p) =>
        (sku !== null && p.sku?.toLowerCase() === sku.toLowerCase()) ||
        p.name.toLowerCase() === name.toLowerCase(),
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

  const fields: Field[] = [
    { key: "purchase_date", label: "Date", type: "date", required: true },
    {
      key: "product_name",
      label: "Product (name or SKU)",
      type: "text",
      autofill: (name) => ({ product_id: products.data?.find((p) => p.name === name)?.id ?? null }),
    },
    {
      key: "new_product_name",
      label: "New product name (if not in the list)",
      type: "text",
      transient: true,
    },
    { key: "new_sku", label: "SKU for the new product", type: "text", transient: true },
    { key: "product_id", label: "Product ID", type: "text", hidden: true },
    {
      key: "pieces",
      label: "Quantity (pieces)",
      type: "number",
      required: true,
      autofill: (v, row) => ({ amount: money(Number(v || 0) * Number(row["unit_cost"] || 0)) }),
    },
    {
      key: "unit_cost",
      label: "Cost per piece (BDT)",
      type: "number",
      transient: true,
      derive: (row) =>
        Number(row["pieces"]) > 0 ? money(Number(row["amount"]) / Number(row["pieces"])) : "",
      autofill: (v, row) => ({ amount: money(Number(row["pieces"] || 0) * Number(v || 0)) }),
    },
    {
      key: "amount",
      label: "Total cost (quantity × cost per piece)",
      type: "number",
      readOnly: true,
      required: true,
    },
    { key: "paid_from", label: PAY_HELP, type: "text" },
    { key: "note", label: "Note", type: "text" },
    stockTypeField,
  ];

  return (
    <RecordsPage
      table="inventory_purchases"
      warnings={["inventory", "credit", "deleting"]}
      title="Inventory purchases"
      subtitle="Adds to Products at weighted average cost. Choose Old for stock you already own: it adds to stock with no cash effect. New paid purchases reduce the wallet; unpaid purchases become a supplier payable. A SKU or name that already exists is reused, never duplicated."
      fields={fields}
      defaults={{ pieces: 0, amount: 0, kind: "purchase" }}
      totals={[{ key: "pieces" }, { key: "amount", label: "Total cost", money: true }]}
      dateKey="purchase_date"
      archive={{ dateKey: "purchase_date", label: "purchases" }}
      optionSources={{ product_name: "products", paid_from: "wallets" }}
      rowFilter={realPurchase}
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
            ? "Quantity must be greater than zero."
            : null)
      }
    />
  );
}

function qtyRateFields(itemLabel: string, itemKey: string, extra: Field[] = []): Field[] {
  const total = (qty: unknown, rate: unknown) => money(Number(qty || 0) * Number(rate || 0));
  return [
    { key: "purchase_date", label: "Date", type: "date", required: true },
    { key: itemKey, label: itemLabel, type: "text", required: true },
    ...extra,
    {
      key: "qty",
      label: "Quantity",
      type: "number",
      required: true,
      autofill: (v, row) => ({ total_cost: total(v, row["rate"]) }),
    },
    {
      key: "rate",
      label: "Cost per piece (BDT)",
      type: "number",
      required: true,
      autofill: (v, row) => ({ total_cost: total(row["qty"], v) }),
    },
    {
      key: "total_cost",
      label: "Total cost (quantity × cost per piece)",
      type: "number",
      transient: true,
      readOnly: true,
      derive: (row) => total(row["qty"], row["rate"]),
    },
    { key: "paid_from", label: PAY_HELP, type: "text" },
    { key: "note", label: "Note", type: "text" },
  ];
}
const withStockType = (fields: Field[]): Field[] => [stockTypeField, ...fields];

function AccessoryPurchases() {
  const stock = useSupplyStock();
  const known = (stock.data ?? []).map((s) => s.item);
  const fields = withStockType(
    qtyRateFields("Item (pick an existing item, or type a new name)", "item", []),
  );
  return (
    <RecordsPage
      table="accessory_purchases"
      warnings={["credit", "deleting"]}
      title="Accessories / supplies purchases"
      subtitle={`Adds to Accessories at weighted average cost. Choose Old for items you already own: no cash effect. New paid purchases reduce the wallet; unpaid purchases become a payable. Existing items: ${known.length ? known.join(", ") : "none yet"}.`}
      fields={fields}
      defaults={{ qty: 0, rate: 0, kind: "purchase", total_cost: 0 }}
      dateKey="purchase_date"
      archive={{ dateKey: "purchase_date", label: "supply purchases" }}
      optionSources={{ paid_from: "wallets" }}
      rowFilter={realPurchase}
      beforeSave={async (v) => noCashForOld(v)}
    />
  );
}

function AssetPurchases() {
  return (
    <RecordsPage
      table="asset_purchases"
      warnings={["credit", "deleting"]}
      title="Asset purchases"
      subtitle="For a NEW asset bought now. An asset you already own (Old) is added on the Assets page and uses no cash. Each asset purchase creates a Fixed Asset record automatically (see Assets for depreciation). Paid purchases reduce the wallet; unpaid purchases become an asset payable. It is not an expense."
      fields={qtyRateFields("Asset name", "item")}
      defaults={{ qty: 1, rate: 0, total_cost: 0 }}
      dateKey="purchase_date"
      archive={{ dateKey: "purchase_date", label: "asset purchases" }}
      optionSources={{ paid_from: "wallets" }}
    />
  );
}
