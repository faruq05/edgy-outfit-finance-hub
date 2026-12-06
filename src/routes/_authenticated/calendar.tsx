import { createFileRoute } from "@tanstack/react-router";
import { RecordsPage } from "@/components/app/RecordsPage";
export const Route = createFileRoute("/_authenticated/calendar")({
  head: () => ({ meta: [
    { title: "Reminders — Edgy Outfit" },
    { name: "description", content: "Reminders for Edgy Outfit financial management." },
    { property: "og:title", content: "Reminders — Edgy Outfit" },
    { property: "og:description", content: "Reminders for Edgy Outfit financial management." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: Page,
});
function Page() { return (<RecordsPage table="reminders" title="Reminders" fields={[{"key": "title", "label": "Title", "type": "text", "required": true}, {"key": "remind_date", "label": "Date", "type": "date", "required": true}, {"key": "category", "label": "Category", "type": "text", "required": true}, {"key": "recurrence", "label": "Recurrence", "type": "select", "options": ["none", "weekly", "monthly", "yearly"], "required": true}, {"key": "done", "label": "Completed", "type": "bool"}, {"key": "note", "label": "Note", "type": "textarea"}]} defaults={{"recurrence": "none", "done": false}} />); }
