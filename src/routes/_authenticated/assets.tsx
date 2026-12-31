import { createFileRoute } from "@tanstack/react-router";
import { AssetsPage } from "@/components/v3/MoneyPages";

export const Route = createFileRoute("/_authenticated/assets")({
  head: () => ({ meta: [{ title: "Assets — Edgy Outfit" }] }),
  component: () => <AssetsPage />,
});
