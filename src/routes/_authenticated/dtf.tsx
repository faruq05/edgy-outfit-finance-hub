import { createFileRoute } from "@tanstack/react-router";
import { DtfPage } from "@/components/app/DtfPage";

export const Route = createFileRoute("/_authenticated/dtf")({
  head: () => ({
    meta: [
      { title: "DTF — Edgy Outfit" },
      { name: "description", content: "DTF stock by size and type, purchase batches, production usage and direct sales for Edgy Outfit." },
      { property: "og:title", content: "DTF — Edgy Outfit" },
      { property: "og:description", content: "DTF stock by size and type, purchase batches, production usage and direct sales for Edgy Outfit." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

function Page() {
  return <DtfPage />;
}
