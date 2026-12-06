import { createFileRoute } from "@tanstack/react-router";
import { HistoryPage } from "@/components/app/RecordsPage";
export const Route = createFileRoute("/_authenticated/documents")({
  head: () => ({ meta: [
    { title: "Documents — Edgy Outfit" },
    { name: "description", content: "Documents for Edgy Outfit financial management." },
    { property: "og:title", content: "Documents — Edgy Outfit" },
    { property: "og:description", content: "Documents for Edgy Outfit financial management." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: Page,
});
function Page() { return (<HistoryPage table="documents" title="Documents" columns={[{key:"name",label:"Name"},{key:"category",label:"Category"},{key:"linked_ref",label:"Linked record"},{key:"created_at",label:"Uploaded"}]} />); }
