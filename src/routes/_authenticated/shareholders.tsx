import { createFileRoute } from "@tanstack/react-router";
import { ShareholdersPage } from "@/components/app/ShareholdersPage";
export const Route = createFileRoute("/_authenticated/shareholders")({
  head: () => ({ meta: [
    { title: "Shareholders — Edgy Outfit" },
    { name: "description", content: "Shareholder ownership, business valuation, share value and investors for Edgy Outfit." },
    { property: "og:title", content: "Shareholders — Edgy Outfit" },
    { property: "og:description", content: "Shareholder ownership, business valuation, share value and investors for Edgy Outfit." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: Page,
});
function Page() { return <ShareholdersPage />; }
