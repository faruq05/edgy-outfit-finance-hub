import { createFileRoute } from "@tanstack/react-router";
import { ActivityPage } from "@/components/app/ActivityPage";
export const Route = createFileRoute("/_authenticated/activity")({
  head: () => ({ meta: [{ title: "Activity log — Edgy Outfit" }, { name: "description", content: "Who changed what in Edgy Outfit." }] }),
  component: ActivityPage,
});
