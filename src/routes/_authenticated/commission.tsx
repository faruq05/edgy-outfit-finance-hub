import { createFileRoute } from "@tanstack/react-router";
import { CommissionPage } from "@/components/v3/MoneyPages";

export const Route = createFileRoute("/_authenticated/commission")({
  head: () => ({ meta: [{ title: "Commission — Edgy Outfit" }] }),
  component: () => <CommissionPage />,
});
