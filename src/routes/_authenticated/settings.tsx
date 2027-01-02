import { createFileRoute } from "@tanstack/react-router";
import { SettingsPageV3 } from "@/components/v3/CompanyPages";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [{ title: "Settings — Edgy Outfit" }] }),
  component: () => <SettingsPageV3 />,
});
