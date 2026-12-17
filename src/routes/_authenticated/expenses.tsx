import { createFileRoute } from "@tanstack/react-router";
import { ExpensesPage } from "@/components/v3/MoneyPages";

export const Route = createFileRoute("/_authenticated/expenses")({
  head: () => ({ meta: [{ title: "Expenses — Edgy Outfit" }] }),
  component: () => <ExpensesPage />,
});
