import { createFileRoute } from "@tanstack/react-router";
import { HistoryPage } from "@/components/app/RecordsPage";
export const Route = createFileRoute("/_authenticated/import")({
  head: () => ({ meta: [
    { title: "Excel import history — Edgy Outfit" },
    { name: "description", content: "Excel import history for Edgy Outfit financial management." },
    { property: "og:title", content: "Excel import history — Edgy Outfit" },
    { property: "og:description", content: "Excel import history for Edgy Outfit financial management." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: Page,
});
function Page() { return (<HistoryPage table="import_logs" title="Excel import history" columns={[{key:"file_name",label:"File"},{key:"inserted",label:"Inserted"},{key:"updated",label:"Updated"},{key:"skipped",label:"Skipped"},{key:"issues",label:"Issues"},{key:"created_at",label:"Date"}]} />); }
