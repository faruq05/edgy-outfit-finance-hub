import { createFileRoute } from "@tanstack/react-router";
import { DocumentsPage } from "@/components/app/DocumentsPage";
export const Route = createFileRoute("/_authenticated/documents")({
  head: () => ({ meta: [
    { title: "Documents — Edgy Outfit" },
    { name: "description", content: "Documents for Edgy Outfit financial management." },
    { property: "og:title", content: "Documents — Edgy Outfit" },
    { property: "og:description", content: "Documents for Edgy Outfit financial management." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: DocumentsPage,
});
