import { createFileRoute } from "@tanstack/react-router";
import { RecordsPage } from "@/components/app/RecordsPage";
export const Route = createFileRoute("/_authenticated/suppliers")({
  head: () => ({ meta: [{ title: "Suppliers — Edgy Outfit" }, { name: "description", content: "Supplier directory for Edgy Outfit." }] }),
  component: Page,
});
function Page() {
  return (
    <RecordsPage
      table="suppliers"
      title="Suppliers"
      subtitle="People and shops you buy stock, accessories and assets from."
      fields={[
        { key: "name", label: "Supplier", type: "text", required: true },
        { key: "phone", label: "Phone", type: "text" },
        { key: "email", label: "Email", type: "text" },
        { key: "address", label: "Address", type: "textarea" },
        { key: "note", label: "Note", type: "text" },
      ]}
    />
  );
}
