import { createFileRoute } from "@tanstack/react-router";
import { CustomersPage } from "@/components/app/CustomersPage";
export const Route = createFileRoute("/_authenticated/customers")({
  head: () => ({ meta: [{ title: "Customers — Edgy Outfit" }, { name: "description", content: "Customer directory for Edgy Outfit." }] }),
  component: CustomersPage,
});
