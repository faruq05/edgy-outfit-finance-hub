import { createFileRoute } from "@tanstack/react-router";
import { ArchivePageV3 } from "@/components/v3/ToolPages";

export const Route = createFileRoute("/_authenticated/archive")({
  head: () => ({ meta: [{ title: "Archive — Edgy Outfit" }] }),
  component: () => <ArchivePageV3 />,
});
