import { createFileRoute } from "@tanstack/react-router";
import { CustomersPage } from "@/components/v3/CompanyPages";

export const Route = createFileRoute("/_authenticated/customers")({
  head: () => ({ meta: [{ title: "Customers — Edgy Outfit" }] }),
  component: () => <CustomersPage />,
});
