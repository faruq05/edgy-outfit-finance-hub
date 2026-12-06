import { createFileRoute } from "@tanstack/react-router";
import { ExcelImportPage } from "@/components/app/ExcelImportPage";

export const Route = createFileRoute("/_authenticated/import")({
  head: () => ({ meta: [
    { title: "Excel import — Edgy Outfit" },
    { name: "description", content: "Validate, preview, and import the Edgy Outfit financial workbook without duplicate records." },
    { property: "og:title", content: "Excel import — Edgy Outfit" },
    { property: "og:description", content: "Validate, preview, and import the Edgy Outfit financial workbook without duplicate records." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: ExcelImportPage,
});
