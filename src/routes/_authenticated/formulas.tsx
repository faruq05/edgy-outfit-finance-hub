import { createFileRoute } from "@tanstack/react-router";
import { FormulaChamber } from "@/components/app/FormulaChamber";

export const Route = createFileRoute("/_authenticated/formulas")({
  head: () => ({
    meta: [
      { title: "Formula Chamber — Edgy Outfit" },
      { name: "description", content: "View, edit, preview and restore the business formulas for Edgy Outfit, with full history." },
      { property: "og:title", content: "Formula Chamber — Edgy Outfit" },
      { property: "og:description", content: "View, edit, preview and restore the business formulas for Edgy Outfit, with full history." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Page,
});

function Page() {
  return <FormulaChamber />;
}
