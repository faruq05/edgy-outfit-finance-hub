import { describe, expect, it } from "vitest";
import { archiveBlockReason, archiveCutoff } from "@/lib/archive";

const today = new Date("2027-03-15T10:00:00Z");

describe("archive rules", () => {
  it("allows records more than 30 days old", () => {
    expect(archiveCutoff(today)).toBe("2027-02-13");
    expect(archiveBlockReason({ date: "2027-02-13", status: "Delivered" }, today)).toBeNull();
    expect(archiveBlockReason({ date: "2027-01-01" }, today)).toBeNull();
  });
  it("blocks recent records, pending orders, undated and already archived records", () => {
    expect(archiveBlockReason({ date: "2027-02-14", status: "Delivered" }, today)).toMatch(/30 days old/);
    expect(archiveBlockReason({ date: "2027-01-01", status: "Pending" }, today)).toMatch(/Pending/);
    expect(archiveBlockReason({ date: null }, today)).toMatch(/no date/);
    expect(archiveBlockReason({ date: "2027-01-01", archived_at: "2027-03-01T00:00:00Z" }, today)).toMatch(/Already/);
  });
});
