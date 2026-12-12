import { describe, expect, it } from "vitest";
import { generatePassword, inviteMessage, validateNewMember } from "@/lib/team";

describe("validateNewMember", () => {
  it("cleans the email and keeps the role", () => {
    expect(
      validateNewMember({ email: "  Staff@Example.COM ", password: "abcd1234", role: "staff" }),
    ).toEqual({
      email: "staff@example.com",
      password: "abcd1234",
      role: "staff",
    });
  });
  it("rejects bad emails, short passwords and unknown roles", () => {
    expect(() =>
      validateNewMember({ email: "nope", password: "abcd1234", role: "staff" }),
    ).toThrow();
    expect(() =>
      validateNewMember({ email: "a@b.co", password: "short", role: "staff" }),
    ).toThrow();
    expect(() =>
      validateNewMember({ email: "a@b.co", password: "abcd1234", role: "owner" }),
    ).toThrow();
    expect(() => validateNewMember(null)).toThrow();
  });
});

describe("generatePassword and inviteMessage", () => {
  it("makes 12 characters without look-alikes", () => {
    for (let i = 0; i < 50; i++)
      expect(generatePassword()).toMatch(/^[a-hj-km-np-zA-HJ-NP-Z2-9]{12}$/);
  });
  it("shows only the site, email, password and access", () => {
    const msg = inviteMessage({
      site: "https://x.test",
      email: "a@b.co",
      password: "pw123456",
      role: "staff",
    });
    expect(msg).toContain("Email: a@b.co");
    expect(msg).toContain("Password: pw123456");
    expect(msg).toContain("Open: https://x.test");
  });
});
