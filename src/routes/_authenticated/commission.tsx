import { createFileRoute } from "@tanstack/react-router";
import { CommissionPanel } from "@/components/app/V2Panels";

export const Route = createFileRoute("/_authenticated/commission")({
  head: () => ({
    meta: [
      { title: "Commission — Edgy Outfit" },
      { name: "description", content: "Commission people, accruals and payouts for Edgy Outfit." },
      { property: "og:title", content: "Commission — Edgy Outfit" },
      {
        property: "og:description",
        content: "Commission people, accruals and payouts for Edgy Outfit.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CommissionPanel,
});
