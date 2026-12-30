import { createFileRoute } from "@tanstack/react-router";
import { RecordsPage } from "@/components/app/RecordsPage";
import type { Field } from "@/components/app/CrudPage";
import { AssetDepreciation } from "@/components/app/AssetDepreciation";

const assetFields: Field[] = [
  { key: "asset_code", label: "Asset ID", type: "text", required: true },
  { key: "name", label: "Asset name", type: "text", required: true },
  { key: "category", label: "Category", type: "text" },
  { key: "purchase_date", label: "Purchase date", type: "date", required: true },
  { key: "original_cost", label: "Original cost (BDT)", type: "number", required: true },
  { key: "quantity", label: "Quantity", type: "number", required: true },
  { key: "supplier", label: "Supplier", type: "text" },
  { key: "payment_account", label: "Payment account", type: "text" },
  {
    key: "depreciation_method",
    label: "Depreciation method",
    type: "select",
    options: ["straight_line", "reducing_balance"],
    required: true,
  },
  { key: "useful_life_years", label: "Useful life (years)", type: "number" },
  { key: "depreciation_rate", label: "Rate (reducing balance, 0–1)", type: "number" },
  { key: "salvage_value", label: "Salvage value (BDT)", type: "number" },
  { key: "accumulated_depreciation", label: "Accumulated depreciation (BDT)", type: "number" },
  { key: "status", label: "Status", type: "select", options: ["active", "inactive", "disposed"], required: true },
  { key: "disposed_on", label: "Disposed on", type: "date" },
  { key: "disposal_proceeds", label: "Disposal proceeds (BDT)", type: "number" },
  { key: "note", label: "Note", type: "text" },
];

export const Route = createFileRoute("/_authenticated/assets")({
  head: () => ({
    meta: [
      { title: "Assets — Edgy Outfit" },
      { name: "description", content: "Fixed asset register, depreciation and disposals for Edgy Outfit." },
      { property: "og:title", content: "Assets — Edgy Outfit" },
      { property: "og:description", content: "Fixed asset register, depreciation and disposals for Edgy Outfit." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <div className="space-y-6">
      <AssetDepreciation />
      <RecordsPage
        table="fixed_assets"
        warnings={["assetRegister", "deleting"]}
        title="Assets"
        subtitle="Add an asset you already own (Old) here: it uses no cash. A new asset you buy now goes under Purchases > Asset Purchase. Set an asset to Inactive instead of deleting it."
        fields={assetFields}
        defaults={{ quantity: 1, salvage_value: 0, accumulated_depreciation: 0, depreciation_method: "straight_line", status: "active", is_opening: false }}
        dateKey="purchase_date"
        optionSources={{ payment_account: "wallets" }}
      />
    </div>
  );
}
