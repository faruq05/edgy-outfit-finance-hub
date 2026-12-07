import { createFileRoute } from "@tanstack/react-router";
import { SettingsPage } from "@/components/app/SettingsPage";
export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [
    { title: "Settings — Edgy Outfit" },
    { name: "description", content: "Settings for Edgy Outfit financial management." },
    { property: "og:title", content: "Settings — Edgy Outfit" },
    { property: "og:description", content: "Settings for Edgy Outfit financial management." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: Page,
});
function Page() { return <SettingsPage />; }
