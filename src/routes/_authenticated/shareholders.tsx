import { createFileRoute } from "@tanstack/react-router";
import { ShareholdersPage } from "@/components/v3/ShareholderPages";

export const Route = createFileRoute("/_authenticated/shareholders")({
  head: () => ({ meta: [{ title: "Shareholders — Edgy Outfit" }] }),
  component: () => <ShareholdersPage />,
});
