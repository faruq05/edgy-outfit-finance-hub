import { createFileRoute } from "@tanstack/react-router";
import { StockPage } from "@/components/v3/StockPage";

export const Route = createFileRoute("/_authenticated/accessories")({
  head: () => ({ meta: [{ title: "Accessories — Edgy Outfit" }] }),
  component: () => <StockPage module="accessory" />,
});
