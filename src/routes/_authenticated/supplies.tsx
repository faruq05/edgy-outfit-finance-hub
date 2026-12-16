import { createFileRoute } from "@tanstack/react-router";
import { RecordsPage } from "@/components/app/RecordsPage";
import type { Field } from "@/components/app/CrudPage";

const supplyFields: Field[] = [
  { key: "purchase_date", label: "Purchase date", type: "date", required: true },
  {
    key: "item",
    label: "Supply name (e.g. poly bag, tape, sticker)",
    type: "text",
    required: true,
  },
  { key: "qty", label: "Quantity bought", type: "number", required: true },
  { key: "rate", label: "Cost per piece (BDT)", type: "number", required: true },
  { key: "paid_from", label: "Paid from (leave empty if on credit)", type: "text" },
  { key: "note", label: "Note (optional)", type: "text" },
];

export const Route = createFileRoute("/_authenticated/supplies")({
  head: () => ({
    meta: [
      { title: "Accessories & supplies — Edgy Outfit" },
      { name: "description", content: "Accessories and supplies stock for Edgy Outfit." },
      { property: "og:title", content: "Accessories & supplies — Edgy Outfit" },
      { property: "og:description", content: "Accessories and supplies stock for Edgy Outfit." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <RecordsPage
      table="accessory_purchases"
      warnings={["credit", "deleting"]}
      title="Accessories & supplies"
      subtitle="Packaging and accessories you buy: poly bags, tape, stickers, tags. Each purchase adds to stock at weighted average cost. Orders use these items when you add packaging."
      fields={supplyFields}
      defaults={{ qty: 0, rate: 0 }}
      dateKey="purchase_date"
      archive={{ dateKey: "purchase_date", label: "supply purchases" }}
      optionSources={{ paid_from: "wallets" }}
    />
  );
}
