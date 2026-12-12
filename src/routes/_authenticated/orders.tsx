import { createFileRoute } from "@tanstack/react-router";
import { RecordsPage } from "@/components/app/RecordsPage";
import type { Field } from "@/components/app/CrudPage";
import { ReceiptButton } from "@/components/app/RowActions";
import { useOrderColumns } from "@/components/app/FinanceColumns";
import { useFinance, useTable } from "@/lib/data";
import { stockProblem } from "@/lib/breakeven";
export const Route = createFileRoute("/_authenticated/orders")({
  head: () => ({
    meta: [
      { title: "Orders — Edgy Outfit" },
      { name: "description", content: "Orders for Edgy Outfit financial management." },
      { property: "og:title", content: "Orders — Edgy Outfit" },
      { property: "og:description", content: "Orders for Edgy Outfit financial management." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});
function Page() {
  const computed = useOrderColumns();
  const products = useTable("products");
  const finance = useFinance();
  const productOf = (name: unknown) => products.data?.find((p) => p.name === name);
  const fields: Field[] = [
    { key: "order_date", label: "Date", type: "date", required: true },
    { key: "order_no", label: "Order no.", type: "text", required: true },
    { key: "customer_name", label: "Customer", type: "text" },
    { key: "phone", label: "Phone", type: "text" },
    { key: "address", label: "Address", type: "textarea", hideInTable: true },
    // Choosing a product fills in its selling price; it can still be changed for discounts.
    {
      key: "product_name",
      label: "Product",
      type: "text",
      required: true,
      autofill: (name) => {
        const p = productOf(name);
        return {
          product_id: p?.id ?? null,
          ...(p?.usual_price ? { unit_price: p.usual_price } : {}),
        };
      },
    },
    { key: "product_id", label: "Product ID", type: "text", hidden: true },
    { key: "qty", label: "Quantity", type: "number", required: true },
    { key: "unit_price", label: "Price per piece (BDT)", type: "number", required: true },
    { key: "delivery_charge", label: "Delivery charge (BDT)", type: "number" },
    {
      key: "status",
      label: "Status",
      type: "select",
      options: ["Delivered", "Pending", "Returned", "Cancelled"],
      bulk: true,
    },
    { key: "payment_received", label: "Payment received", type: "bool", bulk: true },
    { key: "wallet", label: "Wallet", type: "text" },
    { key: "courier_cost", label: "Courier cost (BDT)", type: "number", hideInTable: true },
    { key: "design_cost", label: "Design cost (BDT)", type: "number", hideInTable: true },
    { key: "packaging_cost", label: "Packaging cost (BDT)", type: "number", hideInTable: true },
    { key: "boosting_cost", label: "Boosting cost (BDT)", type: "number", hideInTable: true },
    { key: "other_cost", label: "Other cost (BDT)", type: "number", hideInTable: true },
  ];
  return (
    <RecordsPage
      table="orders"
      title="Orders"
      subtitle="Only delivered orders count as sales and profit."
      fields={fields}
      computed={computed}
      validate={(v, id) =>
        finance.data
          ? stockProblem(finance.data, {
              id,
              product_name: String(v["product_name"] ?? ""),
              product_id: (v["product_id"] as string | null) ?? null,
              qty: Number(v["qty"] ?? 0),
              status: String(v["status"] ?? ""),
            })
          : null
      }
      rowActions={(row) => <ReceiptButton row={row} />}
      totals={[
        { key: "Sale", money: true },
        { key: "Profit", money: true },
        { key: "Pending cash", money: true },
        { key: "qty", label: "Pieces" },
      ]}
      filterKey="status"
      dateKey="order_date"
      archive={{ dateKey: "order_date", label: "orders" }}
      optionSources={{ product_name: "products", wallet: "wallets" }}
      defaults={{
        qty: 1,
        unit_price: 0,
        delivery_charge: 0,
        status: "Delivered",
        payment_received: false,
        courier_cost: 0,
        design_cost: 0,
        packaging_cost: 0,
        boosting_cost: 0,
        other_cost: 0,
      }}
    />
  );
}
