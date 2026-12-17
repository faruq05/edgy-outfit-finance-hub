import { createFileRoute } from "@tanstack/react-router";
import { StockPage } from "@/components/v3/StockPage";

export const Route = createFileRoute("/_authenticated/dtf")({
  head: () => ({ meta: [{ title: "DTF — Edgy Outfit" }] }),
  component: () => <StockPage module="dtf" />,
});
