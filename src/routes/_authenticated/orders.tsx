import { createFileRoute } from "@tanstack/react-router";
import { RecordsPage } from "@/components/app/RecordsPage";
export const Route = createFileRoute("/_authenticated/orders")({
  head: () => ({ meta: [
    { title: "Orders — Edgy Outfit" },
    { name: "description", content: "Orders for Edgy Outfit financial management." },
    { property: "og:title", content: "Orders — Edgy Outfit" },
    { property: "og:description", content: "Orders for Edgy Outfit financial management." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: Page,
});
function Page() { return (<RecordsPage table="orders" title="Orders" fields={[{"key": "order_date", "label": "Date", "type": "date", "required": true}, {"key": "order_no", "label": "Order no.", "type": "text", "required": true}, {"key": "customer_name", "label": "Customer", "type": "text"}, {"key": "phone", "label": "Phone", "type": "text"}, {"key": "address", "label": "Address", "type": "textarea"}, {"key": "product_name", "label": "Product", "type": "text", "required": true}, {"key": "qty", "label": "Quantity", "type": "number", "required": true}, {"key": "unit_price", "label": "Price per piece (BDT)", "type": "number", "required": true}, {"key": "delivery_charge", "label": "Delivery charge (BDT)", "type": "number"}, {"key": "status", "label": "Status", "type": "select", "options": ["Delivered", "Pending", "Returned", "Cancelled"]}, {"key": "payment_received", "label": "Payment received", "type": "bool"}, {"key": "wallet", "label": "Wallet", "type": "text"}, {"key": "courier_cost", "label": "Courier cost (BDT)", "type": "number"}, {"key": "design_cost", "label": "Design cost (BDT)", "type": "number"}, {"key": "packaging_cost", "label": "Packaging cost (BDT)", "type": "number"}, {"key": "boosting_cost", "label": "Boosting cost (BDT)", "type": "number"}, {"key": "other_cost", "label": "Other cost (BDT)", "type": "number"}]} defaults={{"qty": 1, "unit_price": 0, "delivery_charge": 0, "status": "Delivered", "payment_received": false, "courier_cost": 0, "design_cost": 0, "packaging_cost": 0, "boosting_cost": 0, "other_cost": 0}} />); }
