import { useState, type FormEvent } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useRemove, useSave, useTable } from "@/lib/data";
import {
  daysInRange,
  eventStatus,
  expandReminders,
  localToday,
  moveDate,
  parseDate,
  viewRange,
  visibleRange,
  type CalendarEvent,
  type CalendarView,
  type Reminder,
} from "@/lib/calendar";
import { cn } from "@/lib/utils";

const selectClass =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const views: CalendarView[] = ["month", "week", "day"];
const recurrences = ["none", "weekly", "monthly", "yearly"];
type StatusFilter = "all" | "open" | ReturnType<typeof eventStatus>;

function formatDate(
  date: string,
  options: Intl.DateTimeFormatOptions = { dateStyle: "medium" },
) {
  return new Intl.DateTimeFormat("en", {
    ...options,
    timeZone: "UTC",
  }).format(parseDate(date));
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong.";
}

export function CalendarPage() {
  const reminders = useTable("reminders");
  const finance = { data: { orders: (useTable("orders").data ?? []) as any[], dues: [] as any[] }, isPending: false, error: null as Error | null, refetch: async () => undefined };
  const payables = useTable("payables");
  const openRec = useTable("opening_receivables");
  const save = useSave("reminders");
  const remove = useRemove("reminders");

  const today = localToday();
  const [anchor, setAnchor] = useState(today);
  const [view, setView] = useState<CalendarView>("month");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Reminder | null>(null);
  const [newDate, setNewDate] = useState(today);
  const [detail, setDetail] = useState<CalendarEvent | null>(null);
  const [actionError, setActionError] = useState("");

  const busy = save.isPending || remove.isPending;
  const range = visibleRange(anchor, view);
  const logicalRange = viewRange(anchor, view);
  const days = daysInRange(range);
  const rows = reminders.data ?? [];
  const invalidDates = Boolean(from && to && from > to);

  const events: CalendarEvent[] = expandReminders(rows, range);

  for (const order of (finance.data?.orders ?? []).filter((o) => !o.voided_at)) {
    events.push({
      key: `order:${order.id}`,
      sourceId: order.id,
      source: "order",
      date: order.order_date,
      title: `Order ${order.order_no}`,
      category: "Orders",
      done: order.status === "Delivered" || order.status === "Cancelled" || order.status === "Returned",
      note: [
        order.customer_name,
        `Status: ${order.status}`,
      ].filter(Boolean).join(" · "),
    });
  }

  for (const due of [
    ...(payables.data ?? []).filter((p) => !p.voided_at && p.due_date).map((p) => ({ id: p.id, due_date: p.due_date as string, title: `Payable: ${p.party_name}`, note: `Amount: ${Number(p.amount).toLocaleString()}` })),
    ...(openRec.data ?? []).filter((r) => !r.voided_at && r.due_date).map((r) => ({ id: r.id, due_date: r.due_date as string, title: `Receivable: ${r.customer_name}`, note: `Amount: ${Number(r.amount).toLocaleString()}` })),
  ]) {
    events.push({ key: `due:${due.id}`, sourceId: due.id, source: "due", date: due.due_date, title: due.title, category: "Dues", done: false, note: due.note });
  }

  const categories = Array.from(new Set([
    "Orders",
    "Dues",
    ...rows.map((row) => row.category),
  ])).sort();

  const filtered = events
    .filter((event) => {
      const currentStatus = eventStatus(event, today);

      return (
        !invalidDates &&
        event.date >= range.start &&
        event.date <= range.end &&
        (!category || event.category === category) &&
        (!from || event.date >= from) &&
        (!to || event.date <= to) &&
        (status === "all" ||
          (status === "open" ? !event.done : currentStatus === status))
      );
    })
    .sort((a, b) =>
      a.date.localeCompare(b.date) ||
      a.title.localeCompare(b.title) ||
      a.key.localeCompare(b.key),
    );

  const overdue = filtered.filter(
    (event) => eventStatus(event, today) === "overdue",
  ).length;

  const upcoming = filtered.filter(
    (event) => eventStatus(event, today) === "upcoming",
  ).length;

  const heading = view === "month"
    ? formatDate(anchor, { month: "long", year: "numeric" })
    : view === "day"
      ? formatDate(anchor, { dateStyle: "full" })
      : `${formatDate(logicalRange.start)} – ${formatDate(logicalRange.end)}`;

  function addReminder(date = anchor) {
    setEditing(null);
    setNewDate(date);
    setActionError("");
    setEditorOpen(true);
  }

  function openEvent(event: CalendarEvent) {
    if (event.source !== "reminder") {
      setDetail(event);
      return;
    }

    const reminder = rows.find((row) => row.id === event.sourceId);
    if (!reminder) return;

    setEditing(reminder);
    setActionError("");
    setEditorOpen(true);
  }

  async function submitReminder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const data = new FormData(event.currentTarget);
    const title = String(data.get("title") ?? "").trim();
    const reminderCategory = String(data.get("category") ?? "").trim();
    const remindDate = String(data.get("remind_date") ?? "");
    const recurrence = String(data.get("recurrence") ?? "none");

    setActionError("");

    try {
      parseDate(remindDate);

      if (!title || !reminderCategory) {
        throw new Error("Enter a title and category.");
      }

      if (!recurrences.includes(recurrence)) {
        throw new Error("Choose a valid recurrence.");
      }

      await save.mutateAsync({
        id: editing?.id,
        values: {
          title,
          category: reminderCategory,
          remind_date: remindDate,
          recurrence,
          done: data.get("done") === "on",
          note: String(data.get("note") ?? "").trim() || null,
        },
      });

      setEditorOpen(false);
      toast.success(editing ? "Reminder updated." : "Reminder added.");
    } catch (error) {
      setActionError(errorMessage(error));
    }
  }

  async function toggleDone() {
    if (!editing || busy) return;
    setActionError("");

    try {
      await save.mutateAsync({
        id: editing.id,
        values: { done: !editing.done },
      });
      setEditorOpen(false);
      toast.success(editing.done ? "Reminder reopened." : "Reminder completed.");
    } catch (error) {
      setActionError(errorMessage(error));
    }
  }

  async function deleteReminder() {
    if (!editing || busy) return;

    const recurring = editing.recurrence !== "none";
    if (!window.confirm(
      recurring
        ? "Delete this reminder and every occurrence in its series?"
        : "Delete this reminder?",
    )) return;

    setActionError("");

    try {
      await remove.mutateAsync([editing.id]);
      setEditorOpen(false);
      toast.success("Reminder deleted.");
    } catch (error) {
      setActionError(errorMessage(error));
    }
  }

  return (
    <section className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Calendar</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Orders, dues, and reminders
          </p>
        </div>
        <Button onClick={() => addReminder()}>
          <Plus className="mr-2 size-4" aria-hidden="true" />
          Add reminder
        </Button>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label={`Previous ${view}`}
            onClick={() => setAnchor(moveDate(anchor, view, -1))}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <Button
            variant="outline"
            onClick={() => setAnchor(localToday())}
          >
            Today
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label={`Next ${view}`}
            onClick={() => setAnchor(moveDate(anchor, view, 1))}
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>

        <h2 className="text-lg font-semibold" aria-live="polite">
          {heading}
        </h2>

        <div className="flex gap-1" role="group" aria-label="Calendar view">
          {views.map((item) => (
            <Button
              key={item}
              variant={view === item ? "default" : "outline"}
              aria-pressed={view === item}
              onClick={() => setView(item)}
              className="capitalize"
            >
              {item}
            </Button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 rounded-lg border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="space-y-2">
          <Label htmlFor="calendar-category">Category</Label>
          <select
            id="calendar-category"
            className={selectClass}
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option value="">All categories</option>
            {categories.map((item) => (
              <option key={item} value={item}>{item || "Uncategorized"}</option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="calendar-status">Status</Label>
          <select
            id="calendar-status"
            className={selectClass}
            value={status}
            onChange={(event) => setStatus(event.target.value as StatusFilter)}
          >
            <option value="all">All statuses</option>
            <option value="open">Open</option>
            <option value="done">Completed</option>
            <option value="overdue">Overdue</option>
            <option value="today">Today</option>
            <option value="upcoming">Upcoming</option>
          </select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="calendar-from">From</Label>
          <Input
            id="calendar-from"
            type="date"
            value={from}
            max={to || undefined}
            aria-invalid={invalidDates}
            onChange={(event) => setFrom(event.target.value)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="calendar-to">Through</Label>
          <Input
            id="calendar-to"
            type="date"
            value={to}
            min={from || undefined}
            aria-invalid={invalidDates}
            onChange={(event) => setTo(event.target.value)}
          />
        </div>

        <Button
          variant="outline"
          className="self-end"
          onClick={() => {
            setCategory("");
            setStatus("all");
            setFrom("");
            setTo("");
          }}
        >
          Clear filters
        </Button>
      </div>

      {invalidDates && (
        <p role="alert" className="text-sm text-destructive">
          The end date must be on or after the start date.
        </p>
      )}

      <div className="flex flex-wrap gap-3 text-sm" role="status">
        <span className="rounded-full bg-muted px-3 py-1">
          {filtered.length} events
        </span>
        <span className="rounded-full bg-destructive/10 px-3 py-1 text-destructive">
          {overdue} overdue
        </span>
        <span className="rounded-full bg-primary/10 px-3 py-1 text-primary">
          {upcoming} upcoming
        </span>
        <span className="self-center text-muted-foreground">
          In the displayed dates, after filters
        </span>
      </div>

      {reminders.isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading reminders…
        </p>
      )}

      {finance.isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading order and due dates…
        </p>
      )}

      {reminders.error && (
        <div role="alert" className="text-sm text-destructive">
          Could not load reminders: {reminders.error.message}{" "}
          <Button variant="outline" size="sm" onClick={() => void reminders.refetch()}>
            Retry reminders
          </Button>
        </div>
      )}

      {finance.error && (
        <div role="alert" className="text-sm text-destructive">
          Order and due dates are unavailable: {finance.error.message}{" "}
          <Button variant="outline" size="sm" onClick={() => void finance.refetch()}>
            Retry finance data
          </Button>
        </div>
      )}

      <div
        className="overflow-x-auto rounded-lg border border-border bg-card"
        aria-label={`${view} calendar`}
      >
        <div className={view === "month" ? "min-w-[700px]" : undefined}>
          {view === "month" && (
            <div className="grid grid-cols-7 border-b border-border bg-muted/40">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
                <div
                  key={day}
                  className="p-3 text-center text-xs font-medium text-muted-foreground"
                >
                  {day}
                </div>
              ))}
            </div>
          )}

          <div className={cn(
            "grid",
            view === "month"
              ? "grid-cols-7"
              : view === "week"
                ? "grid-cols-1 md:grid-cols-2 xl:grid-cols-7"
                : "grid-cols-1",
          )}>
            {days.map((date) => {
              const dayEvents = filtered.filter((event) => event.date === date);
              const outsideMonth =
                view === "month" && date.slice(0, 7) !== anchor.slice(0, 7);

              return (
                <section
                  key={date}
                  aria-label={formatDate(date, { dateStyle: "full" })}
                  className={cn(
                    "min-w-0 border-b border-r border-border p-2",
                    view === "month" ? "min-h-36" : "min-h-48",
                    outsideMonth && "bg-muted/30",
                    date === today && "bg-primary/5",
                  )}
                >
                  <div className="mb-2 flex items-center justify-between gap-1">
                    <button
                      type="button"
                      aria-label={`View ${formatDate(date)}`}
                      aria-current={date === today ? "date" : undefined}
                      className={cn(
                        "cursor-pointer rounded-md px-2 py-1 text-sm font-medium text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        date === today && "bg-primary text-primary-foreground hover:bg-primary/90",
                        outsideMonth && "text-muted-foreground",
                      )}
                      onClick={() => {
                        setAnchor(date);
                        setView("day");
                      }}
                    >
                      {view === "month"
                        ? Number(date.slice(-2))
                        : formatDate(date, { weekday: "short", month: "short", day: "numeric" })}
                    </button>

                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      aria-label={`Add reminder for ${formatDate(date)}`}
                      onClick={() => addReminder(date)}
                    >
                      <Plus className="size-3.5" />
                    </Button>
                  </div>

                  <div className="space-y-2">
                    {dayEvents.map((event) => {
                      const currentStatus = eventStatus(event, today);

                      return (
                        <button
                          key={event.key}
                          type="button"
                          onClick={() => openEvent(event)}
                          className={cn(
                            "block w-full cursor-pointer whitespace-normal rounded-md border border-border bg-background p-2 text-left text-xs text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            currentStatus === "overdue" && "border-destructive/40 bg-destructive/5",
                            currentStatus === "upcoming" && "border-primary/30",
                            event.done && "bg-muted text-muted-foreground",
                          )}
                        >
                          <span className={cn(
                            "block break-words font-medium",
                            event.done && "line-through",
                          )}>
                            {event.title}
                          </span>
                          <span className="mt-1 block break-words text-muted-foreground">
                            {event.category} · {currentStatus}
                          </span>
                          <span className="mt-1 block text-muted-foreground">
                            {event.source !== "reminder"
                              ? "Read-only"
                              : event.recurring
                                ? "Recurring reminder"
                                : "Reminder"}
                          </span>
                        </button>
                      );
                    })}

                    {!dayEvents.length && view !== "month" && (
                      <p className="px-2 py-4 text-xs text-muted-foreground">
                        No matching events.
                      </p>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      </div>

      {!reminders.isPending && !finance.isPending && !filtered.length && (
        <p className="text-center text-sm text-muted-foreground">
          No events match these dates and filters.
        </p>
      )}

      <Dialog
        open={editorOpen}
        onOpenChange={(open) => {
          if (!busy) setEditorOpen(open);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit reminder" : "Add reminder"}</DialogTitle>
            <DialogDescription>
              {editing && editing.recurrence !== "none"
                ? "You are editing the entire recurring series, including its original start date. Completion and deletion also affect every occurrence."
                : "Choose a date and optional recurrence for your reminder."}
            </DialogDescription>
          </DialogHeader>

          <form
            key={editing?.id ?? `new:${newDate}`}
            onSubmit={submitReminder}
            className="space-y-4"
          >
            <fieldset disabled={busy} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="reminder-title">Title</Label>
                <Input
                  id="reminder-title"
                  name="title"
                  required
                  autoFocus
                  maxLength={200}
                  defaultValue={editing?.title ?? ""}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="reminder-date">Start date</Label>
                  <Input
                    id="reminder-date"
                    name="remind_date"
                    type="date"
                    required
                    defaultValue={editing?.remind_date ?? newDate}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="reminder-category">Category</Label>
                  <Input
                    id="reminder-category"
                    name="category"
                    required
                    maxLength={80}
                    list="reminder-categories"
                    defaultValue={editing?.category ?? "General"}
                  />
                  <datalist id="reminder-categories">
                    {Array.from(new Set(rows.map((row) => row.category))).map((item) => (
                      <option key={item} value={item} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="reminder-recurrence">Repeat</Label>
                <select
                  id="reminder-recurrence"
                  name="recurrence"
                  className={selectClass}
                  defaultValue={
                    recurrences.includes(editing?.recurrence ?? "")
                      ? editing?.recurrence
                      : "none"
                  }
                >
                  <option value="none">Does not repeat</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                  <option value="yearly">Yearly</option>
                </select>
                <p className="text-xs text-muted-foreground">
                  Missing monthly or yearly dates use the last day of that month.
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="reminder-note">Note</Label>
                <Textarea
                  id="reminder-note"
                  name="note"
                  rows={3}
                  defaultValue={editing?.note ?? ""}
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  id="reminder-done"
                  name="done"
                  type="checkbox"
                  defaultChecked={editing?.done ?? false}
                  className="size-4 accent-primary"
                />
                <Label htmlFor="reminder-done">
                  Completed (all occurrences when recurring)
                </Label>
              </div>
            </fieldset>

            {actionError && (
              <p role="alert" className="text-sm text-destructive">
                {actionError}
              </p>
            )}

            <div className="flex flex-wrap justify-between gap-3 border-t border-border pt-4">
              <div className="flex flex-wrap gap-2">
                {editing && (
                  <>
                    <Button
                      type="button"
                      variant="destructive"
                      disabled={busy}
                      onClick={() => void deleteReminder()}
                    >
                      Delete{editing.recurrence !== "none" ? " series" : ""}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void toggleDone()}
                    >
                      {editing.done ? "Reopen" : "Mark done"}
                      {editing.recurrence !== "none" ? " series" : ""}
                    </Button>
                  </>
                )}
              </div>

              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setEditorOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy ? "Saving…" : "Save reminder"}
                </Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={detail !== null}
        onOpenChange={(open) => {
          if (!open) setDetail(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{detail?.title}</DialogTitle>
            <DialogDescription>
              Read-only event. Make changes on the{" "}
              {detail?.source === "order" ? "Orders" : "Dues"} page.
            </DialogDescription>
          </DialogHeader>
          {detail && (
            <dl className="space-y-4 text-sm">
              <div>
                <dt className="text-muted-foreground">Date</dt>
                <dd>{formatDate(detail.date, { dateStyle: "full" })}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Status</dt>
                <dd className="capitalize">{eventStatus(detail, today)}</dd>
              </div>
              {detail.note && (
                <div>
                  <dt className="text-muted-foreground">Details</dt>
                  <dd className="whitespace-pre-wrap break-words">{detail.note}</dd>
                </div>
              )}
            </dl>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
