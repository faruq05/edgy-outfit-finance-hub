import { createFileRoute } from "@tanstack/react-router";
import { CalendarPage } from "@/components/app/CalendarPage";

export const Route = createFileRoute("/_authenticated/calendar")({
  head: () => ({ meta: [
    { title: "Reminders — Edgy Outfit" },
    { name: "description", content: "Reminders for Edgy Outfit financial management." },
    { property: "og:title", content: "Reminders — Edgy Outfit" },
    { property: "og:description", content: "Reminders for Edgy Outfit financial management." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: CalendarPage,
});
