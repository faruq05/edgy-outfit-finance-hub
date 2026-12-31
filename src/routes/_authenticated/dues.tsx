import { createFileRoute } from "@tanstack/react-router";
import { DuesPage } from "@/components/v3/MoneyPages";

export const Route = createFileRoute("/_authenticated/dues")({
  head: () => ({ meta: [{ title: "Receivables & Payables — Edgy Outfit" }] }),
  component: () => <DuesPage />,
});
