import { createFileRoute } from "@tanstack/react-router";
import { OrdersPage } from "@/components/v3/OrdersPage";

export const Route = createFileRoute("/_authenticated/orders")({
  head: () => ({ meta: [{ title: "Orders — Edgy Outfit" }] }),
  component: () => <OrdersPage />,
});
