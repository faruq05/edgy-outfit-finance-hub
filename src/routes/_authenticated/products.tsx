import { createFileRoute } from "@tanstack/react-router";
import { RecordsPage } from "@/components/app/RecordsPage";
export const Route = createFileRoute("/_authenticated/products")({
  head: () => ({ meta: [
    { title: "Products — Edgy Outfit" },
    { name: "description", content: "Products for Edgy Outfit financial management." },
    { property: "og:title", content: "Products — Edgy Outfit" },
    { property: "og:description", content: "Products for Edgy Outfit financial management." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: Page,
});
function Page() { return (<RecordsPage table="products" title="Products" fields={[{"key": "name", "label": "Product name", "type": "text", "required": true}, {"key": "sku", "label": "SKU", "type": "text"}, {"key": "usual_price", "label": "Selling price (BDT)", "type": "number"}, {"key": "old_cost", "label": "Old stock cost per piece (BDT)", "type": "number"}, {"key": "earlier_investment", "label": "Earlier investment (BDT)", "type": "number"}]} defaults={{"usual_price": 0, "old_cost": 0, "earlier_investment": 0}} />); }
