import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RecordsPage } from "@/components/app/RecordsPage";
import { BreakEvenReportButton } from "@/components/app/BreakEvenReport";
import { useProductColumns } from "@/components/app/FinanceColumns";
import { StockAdjustDialog } from "@/components/app/StockAdjust";
import type { Computed, Field } from "@/components/app/CrudPage";
import { useTable } from "@/lib/data";
import { useProductStock } from "@/lib/stock";
import { fmt } from "@/lib/finance";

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

type Row = Record<string, unknown> & { id: string };

// Legacy columns that counted only the old one-line orders; the stock columns below replace them.
const REPLACED = new Set([
  "Purchased qty",
  "Purchase cost",
  "Avg cost / piece",
  "Sold qty",
  "Sales amount",
  "Remaining stock",
  "Remaining stock cost",
]);

const totalValue = (qty: unknown, cost: unknown) =>
  Math.round(Number(qty || 0) * Number(cost || 0) * 100) / 100;

const fields: Field[] = [
  { key: "image_path", label: "Image", type: "image" },
  { key: "name", label: "Product name", type: "text", required: true },
  { key: "category", label: "Category", type: "text" },
  { key: "sku", label: "SKU", type: "text" },
  { key: "design", label: "Design", type: "text" },
  { key: "size", label: "Size", type: "text" },
  { key: "color", label: "Color", type: "text" },
  { key: "usual_price", label: "Selling price per piece (BDT)", type: "number" },
  {
    key: "cost_per_piece",
    label: "Cost per piece (BDT)",
    type: "number",
    autofill: (v, row) => ({ total_value: totalValue(row["opening_quantity"], v) }),
  },
  {
    key: "opening_quantity",
    label: "Opening quantity (pieces, no cash used)",
    type: "number",
    autofill: (v, row) => ({ total_value: totalValue(v, row["cost_per_piece"]) }),
  },
  {
    key: "total_value",
    label: "Total inventory value (quantity × cost)",
    type: "number",
    transient: true,
    readOnly: true,
    derive: (row) => totalValue(row["opening_quantity"], row["cost_per_piece"]),
  },
  { key: "old_cost", label: "Old stock cost per piece (BDT)", type: "number", hideInTable: true },
  {
    key: "earlier_investment",
    label: "Earlier investment (BDT)",
    type: "number",
    hideInTable: true,
  },
];

function Page() {
  const legacy = useProductColumns();
  const stock = useProductStock();
  const products = useTable("products");
  const [adjusting, setAdjusting] = useState(false);

  const computed: Computed<Row>[] = useMemo(() => {
    const get = (r: Row) => stock.data?.get(String(r["name"]));
    const cols: Computed<Row>[] = [
      { label: "Current stock", value: (r) => get(r)?.stock ?? 0 },
      { label: "Sold qty", value: (r) => get(r)?.sold ?? 0 },
      {
        label: "Cost per piece (avg)",
        value: (r) => get(r)?.avgCost ?? 0,
        render: (r) => fmt(get(r)?.avgCost ?? 0),
      },
      {
        label: "Inventory value",
        value: (r) => get(r)?.value ?? 0,
        render: (r) => fmt(get(r)?.value ?? 0),
      },
    ];
    return [...cols, ...legacy.filter((c) => !REPLACED.has(c.label))];
  }, [stock.data, legacy]);

  const items = (products.data ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    stock: stock.data?.get(p.name)?.stock ?? 0,
    avgCost: stock.data?.get(p.name)?.avgCost ?? 0,
  }));

  return (
    <>
      <RecordsPage
        table="products"
        title="Products"
        subtitle="Current stock = opening quantity + purchases + adjustments − pieces on Delivered orders. Inventory value = stock × average cost per piece. Pending and cancelled orders never reduce stock."
        fields={fields}
        computed={computed}
        extra={
          <>
            <Button variant="secondary" onClick={() => setAdjusting(true)}>
              <SlidersHorizontal className="size-4" /> Adjust stock
            </Button>
            <BreakEvenReportButton />
          </>
        }
        defaultSort={{ col: "category", dir: 1 }}
        defaults={{
          old_cost: 0,
          earlier_investment: 0,
          usual_price: 0,
          cost_per_piece: 0,
          opening_quantity: 0,
          total_value: 0,
        }}
      />
      <StockAdjustDialog
        open={adjusting}
        onOpenChange={setAdjusting}
        kind="product"
        items={items}
      />
    </>
  );
}
