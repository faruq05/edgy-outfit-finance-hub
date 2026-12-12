import { describe, expect, it } from "vitest";
import { presetRange, toneFor } from "@/lib/tone";

describe("toneFor", () => {
  it("colours order statuses", () => {
    expect(toneFor("Delivered")).toBe("success");
    expect(toneFor("Pending")).toBe("warning");
    expect(toneFor("Returned")).toBe("danger");
    expect(toneFor("Cancelled")).toBe("danger");
  });
  it("never reads 'not paid' as paid", () => {
    expect(toneFor("Not paid")).toBe("warning");
    expect(toneFor("Paid")).toBe("success");
  });
  it("handles booleans and empty values", () => {
    expect(toneFor(true)).toBe("success");
    expect(toneFor(false)).toBe("neutral");
    expect(toneFor(null)).toBe("neutral");
    expect(toneFor("")).toBe("neutral");
    expect(toneFor("Something else")).toBe("neutral");
  });
});

describe("presetRange", () => {
  const now = new Date("2026-02-14T10:00:00Z");
  it("covers the whole month", () =>
    expect(presetRange("month", now)).toEqual({ from: "2026-02-01", to: "2026-02-28" }));
  it("covers the whole year", () =>
    expect(presetRange("year", now)).toEqual({ from: "2026-01-01", to: "2026-12-31" }));
  it("covers the last 30 days including today", () =>
    expect(presetRange("30d", now)).toEqual({ from: "2026-01-16", to: "2026-02-14" }));
  it("clears the range for all time", () =>
    expect(presetRange("all", now)).toEqual({ from: "", to: "" }));
});
