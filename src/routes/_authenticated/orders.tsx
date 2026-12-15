import { createFileRoute } from "@tanstack/react-router";
import { SalesOrdersPage } from "@/components/app/SalesOrdersPage";

export const Route = createFileRoute("/_authenticated/orders")({
  head: () => ({
    meta: [
      { title: "Orders — Edgy Outfit" },
      { name: "description", content: "Orders for Edgy Outfit financial management." },
      { property: "og:title", content: "Orders — Edgy Outfit" },
      { property: "og:description", content: "Orders for Edgy Outfit financial management." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SalesOrdersPage,
});
