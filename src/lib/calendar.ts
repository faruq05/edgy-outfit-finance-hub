export type CalendarView = "month" | "week" | "day";
export type DateRange = { start: string; end: string };

export type Reminder = {
  id: string;
  title: string;
  remind_date: string;
  category: string;
  recurrence: string;
  done: boolean;
  note: string | null;
};

export type CalendarEvent = {
  key: string;
  sourceId: string;
  source: "reminder" | "order" | "due";
  date: string;
  title: string;
  category: string;
  done: boolean;
  note?: string | null;
  recurring?: boolean;
};

// UTC is used only for date-only arithmetic, never to interpret local timestamps.
export function parseDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new RangeError("Invalid calendar date");
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    throw new RangeError("Invalid calendar date");
  }

  return date;
}

export function dateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function localToday(date = new Date()): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

export function addDays(value: string, days: number): string {
  const date = parseDate(value);
  date.setUTCDate(date.getUTCDate() + days);
  return dateKey(date);
}

function addMonths(value: string, months: number): string {
  const date = parseDate(value);
  const day = date.getUTCDate();

  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);

  const last = new Date(date.getTime());
  last.setUTCMonth(last.getUTCMonth() + 1, 0);

  date.setUTCDate(Math.min(day, last.getUTCDate()));
  return dateKey(date);
}

/** Inclusive logical range. Weeks start on Monday. */
export function viewRange(
  anchor: string,
  view: CalendarView,
): DateRange {
  const date = parseDate(anchor);

  if (view === "day") return { start: anchor, end: anchor };

  if (view === "week") {
    const start = addDays(anchor, -((date.getUTCDay() + 6) % 7));
    return { start, end: addDays(start, 6) };
  }

  const start = `${anchor.slice(0, 7)}-01`;
  date.setUTCMonth(date.getUTCMonth() + 1, 0);

  return { start, end: dateKey(date) };
}

/** Month grids include adjacent dates to complete their first and last weeks. */
export function visibleRange(
  anchor: string,
  view: CalendarView,
): DateRange {
  const range = viewRange(anchor, view);
  if (view !== "month") return range;

  return {
    start: viewRange(range.start, "week").start,
    end: viewRange(range.end, "week").end,
  };
}

export function moveDate(
  anchor: string,
  view: CalendarView,
  direction: -1 | 1,
): string {
  return view === "month"
    ? addMonths(anchor, direction)
    : addDays(anchor, direction * (view === "week" ? 7 : 1));
}

export function daysInRange({ start, end }: DateRange): string[] {
  parseDate(start);
  parseDate(end);

  const days: string[] = [];

  for (let date = start; date <= end; date = addDays(date, 1)) {
    days.push(date);
  }

  return days;
}

/**
 * Expands only within the requested inclusive range.
 * The original seed determines month-end and leap-year behavior.
 * No database records are created and input records are never mutated.
 */
export function expandReminders(
  reminders: readonly Reminder[],
  range: DateRange,
): CalendarEvent[] {
  const days = daysInRange(range);
  const result: CalendarEvent[] = [];

  for (const reminder of reminders) {
    let seed: Date;

    try {
      seed = parseDate(reminder.remind_date);
    } catch {
      continue;
    }

    for (const date of days) {
      if (date < reminder.remind_date) continue;

      const current = parseDate(date);
      let matches = date === reminder.remind_date;

      if (reminder.recurrence === "weekly") {
        matches =
          (current.getTime() - seed.getTime()) % (7 * 86400000) === 0;
      } else if (
        reminder.recurrence === "monthly" ||
        reminder.recurrence === "yearly"
      ) {
        const months =
          (current.getUTCFullYear() - seed.getUTCFullYear()) * 12 +
          current.getUTCMonth() -
          seed.getUTCMonth();

        matches =
          (reminder.recurrence === "monthly" || months % 12 === 0) &&
          addMonths(reminder.remind_date, months) === date;
      }

      if (matches) {
        result.push({
          key: `reminder:${reminder.id}:${date}`,
          sourceId: reminder.id,
          source: "reminder",
          date,
          title: reminder.title,
          category: reminder.category,
          done: reminder.done,
          note: reminder.note,
          recurring: ["weekly", "monthly", "yearly"].includes(
            reminder.recurrence,
          ),
        });
      }
    }
  }

  return result.sort(
    (a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key),
  );
}

export function eventStatus(
  event: Pick<CalendarEvent, "date" | "done">,
  today: string,
): "done" | "overdue" | "today" | "upcoming" {
  return event.done
    ? "done"
    : event.date < today
      ? "overdue"
      : event.date === today
        ? "today"
        : "upcoming";
}
