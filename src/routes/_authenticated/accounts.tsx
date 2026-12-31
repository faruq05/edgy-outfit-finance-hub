import { createFileRoute } from "@tanstack/react-router";
import { AccountsPage } from "@/components/v3/MoneyPages";

export const Route = createFileRoute("/_authenticated/accounts")({
  head: () => ({ meta: [{ title: "Cash & Accounts — Edgy Outfit" }] }),
  component: () => <AccountsPage />,
});
