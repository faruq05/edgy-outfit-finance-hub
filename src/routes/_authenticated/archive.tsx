import { createFileRoute } from "@tanstack/react-router";
import { ArchivePage } from "@/components/app/ArchivePage";
export const Route = createFileRoute("/_authenticated/archive")({
  head: () => ({ meta: [{ title: "Archive — Edgy Outfit" }, { name: "description", content: "Archived orders, purchases and customers." }] }),
  component: ArchivePage,
});
