import { describe, expect, it } from "vitest";
import { neutralizeFormula, toCSV } from "@/lib/export";
import { claimableInvites } from "@/lib/invitations";

describe("spreadsheet formula neutralizing", () => {
  it("prefixes text that a spreadsheet would run as a formula", () => {
    for (const bad of [
      '=HYPERLINK("http://x")',
      "+1+1",
      "-2+3",
      "@SUM(A1)",
      "\t=1",
      "\r=1",
      "  =1",
    ]) {
      expect(neutralizeFormula(bad)).toBe(`'${bad}`);
    }
  });
  it("leaves plain text and plain numbers alone", () => {
    for (const ok of ["Rent", "-500", "12.5", "a=b", "bKash"])
      expect(neutralizeFormula(ok)).toBe(ok);
  });
  it("is applied to CSV cells but keeps real numbers numeric", () => {
    expect(toCSV(["Name", "Amount"], [["=cmd|' /C calc'!A0", -20]])).toBe(
      "Name,Amount\n'=cmd|' /C calc'!A0,-20",
    );
  });
});

describe("claiming invitations", () => {
  const invites = [
    { id: "1", email: "Boss@Example.com", role: "admin" as const, used_at: null },
    { id: "2", email: "staff@example.com", role: "staff" as const, used_at: null },
    { id: "3", email: "old@example.com", role: "staff" as const, used_at: "2026-01-01" },
  ];
  it("grants only an exact, verified email match (case-insensitive)", () => {
    expect(
      claimableInvites({ email: "boss@example.com", emailVerified: true }, invites).map(
        (i) => i.id,
      ),
    ).toEqual(["1"]);
  });
  it("refuses unverified or missing emails", () => {
    expect(claimableInvites({ email: "boss@example.com", emailVerified: false }, invites)).toEqual(
      [],
    );
    expect(claimableInvites({ email: "boss@example.com" }, invites)).toEqual([]);
    expect(claimableInvites({ emailVerified: true }, invites)).toEqual([]);
  });
  it("never treats an email as a pattern", () => {
    expect(claimableInvites({ email: "b_ss@example.com", emailVerified: true }, invites)).toEqual(
      [],
    );
    expect(claimableInvites({ email: "%@example.com", emailVerified: true }, invites)).toEqual([]);
  });
  it("skips used invitations", () => {
    expect(claimableInvites({ email: "old@example.com", emailVerified: true }, invites)).toEqual(
      [],
    );
  });
});
