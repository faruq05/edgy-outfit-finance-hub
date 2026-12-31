import { createFileRoute } from "@tanstack/react-router";
import { StockPage } from "@/components/v3/StockPage";

export const Route = createFileRoute("/_authenticated/products")({
  head: () => ({ meta: [{ title: "Products — Edgy Outfit" }] }),
  component: () => <StockPage module="product" />,
});
