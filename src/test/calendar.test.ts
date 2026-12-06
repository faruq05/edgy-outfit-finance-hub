import { describe, expect, it } from "vitest";
import {
  addDays,
  daysInRange,
  eventStatus,
  expandReminders,
  localToday,
  moveDate,
  parseDate,
  viewRange,
  visibleRange,
  type Reminder,
} from "../lib/calendar";

const seed: Reminder = {
  id: "r1",
  title: "Review",
  category: "Business",
  remind_date: "2024-01-31",
  recurrence: "monthly",
  done: false,
  note: null,
};

const dates = (
  reminder: Partial<Reminder>,
  start: string,
  end: string,
) =>
  expandReminders([{ ...seed, ...reminder }], { start, end })
    .map((event) => event.date);

describe("calendar ranges", () => {
  it("returns inclusive leap-month and Monday-first week ranges", () => {
    expect(viewRange("2024-02-15", "month")).toEqual({
      start: "2024-02-01",
      end: "2024-02-29",
    });
    expect(viewRange("2025-01-01", "week")).toEqual({
      start: "2024-12-30",
      end: "2025-01-05",
    });
    expect(viewRange("2025-01-01", "day")).toEqual({
      start: "2025-01-01",
      end: "2025-01-01",
    });
  });

  it("pads months with complete weeks", () => {
    expect(visibleRange("2024-02-15", "month")).toEqual({
      start: "2024-01-29",
      end: "2024-03-03",
    });
    expect(
      daysInRange(visibleRange("2024-09-10", "month")),
    ).toHaveLength(42);
  });

  it("navigates months without overflow and crosses years", () => {
    expect(moveDate("2024-01-31", "month", 1)).toBe("2024-02-29");
    expect(moveDate("2025-01-31", "month", -1)).toBe("2024-12-31");
    expect(moveDate("2024-12-30", "week", 1)).toBe("2025-01-06");
    expect(moveDate("2024-03-01", "day", -1)).toBe("2024-02-29");
  });

  it("uses date-only arithmetic across daylight-saving boundaries", () => {
    expect(addDays("2025-03-09", 1)).toBe("2025-03-10");
    expect(localToday(new Date(2025, 0, 2, 0, 30))).toBe("2025-01-02");
    expect(() => parseDate("2025-02-30")).toThrow(RangeError);
    expect(daysInRange({
      start: "2025-02-02",
      end: "2025-02-01",
    })).toEqual([]);
  });
});

describe("virtual recurrence", () => {
  it("includes a non-recurring reminder once and respects range bounds", () => {
    expect(
      dates({ recurrence: "none" }, "2024-01-01", "2024-02-29"),
    ).toEqual(["2024-01-31"]);
    expect(
      dates({ recurrence: "none" }, "2024-02-01", "2024-02-29"),
    ).toEqual([]);
  });

  it("expands weekly from the seed, never before it", () => {
    expect(dates(
      { recurrence: "weekly", remind_date: "2024-02-05" },
      "2024-02-01",
      "2024-02-19",
    )).toEqual([
      "2024-02-05",
      "2024-02-12",
      "2024-02-19",
    ]);
  });

  it("clamps month ends without drifting away from the original day", () => {
    expect(dates({}, "2024-01-01", "2024-04-30")).toEqual([
      "2024-01-31",
      "2024-02-29",
      "2024-03-31",
      "2024-04-30",
    ]);
  });

  it("clamps leap-day anniversaries and restores February 29", () => {
    expect(dates(
      { recurrence: "yearly", remind_date: "2024-02-29" },
      "2025-01-01",
      "2028-12-31",
    )).toEqual([
      "2025-02-28",
      "2026-02-28",
      "2027-02-28",
      "2028-02-29",
    ]);
  });

  it("preserves source identity and completion without mutating input", () => {
    const reminder = Object.freeze({ ...seed, done: true });
    const events = expandReminders([reminder], {
      start: "2024-01-01",
      end: "2024-03-31",
    });

    expect(new Set(events.map((event) => event.key)).size).toBe(3);
    expect(events.every(
      (event) => event.sourceId === "r1" && event.done,
    )).toBe(true);
    expect(reminder.remind_date).toBe("2024-01-31");

    expect(expandReminders(
      [{ ...seed, remind_date: "invalid" }],
      { start: "2024-01-01", end: "2024-01-31" },
    )).toEqual([]);
  });

  it("distinguishes completion, overdue, today and upcoming", () => {
    expect(eventStatus(
      { date: "2024-01-01", done: true },
      "2024-02-01",
    )).toBe("done");

    expect(eventStatus(
      { date: "2024-01-31", done: false },
      "2024-02-01",
    )).toBe("overdue");

    expect(eventStatus(
      { date: "2024-02-01", done: false },
      "2024-02-01",
    )).toBe("today");

    expect(eventStatus(
      { date: "2024-02-02", done: false },
      "2024-02-01",
    )).toBe("upcoming");
  });
});
