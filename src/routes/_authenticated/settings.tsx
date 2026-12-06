import { createFileRoute } from "@tanstack/react-router";
import { RecordsPage } from "@/components/app/RecordsPage";
export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [
    { title: "Settings — Edgy Outfit" },
    { name: "description", content: "Settings for Edgy Outfit financial management." },
    { property: "og:title", content: "Settings — Edgy Outfit" },
    { property: "og:description", content: "Settings for Edgy Outfit financial management." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: Page,
});
function Page() { return (<RecordsPage table="expense_categories" title="Expense categories" fields={[{key:"name",label:"Category",type:"text",required:true},{key:"sort",label:"Sort order",type:"number",required:true}]} defaults={{sort:0}} />); }
