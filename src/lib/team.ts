// Pure helpers for creating team accounts (no network), so they can be tested.

export type TeamRole = "admin" | "staff";

export interface NewMemberInput {
  email: string;
  password: string;
  role: TeamRole;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Returns a cleaned copy of the input, or throws an Error with a plain-language reason. */
export function validateNewMember(input: unknown): NewMemberInput {
  const v = (input ?? {}) as Record<string, unknown>;
  const email = typeof v["email"] === "string" ? v["email"].trim().toLowerCase() : "";
  const password = typeof v["password"] === "string" ? v["password"] : "";
  const role = v["role"];
  if (!EMAIL.test(email) || email.length > 254) throw new Error("Enter a valid email address.");
  if (password.length < 8 || password.length > 72)
    throw new Error("The password needs 8 to 72 characters.");
  if (role !== "admin" && role !== "staff") throw new Error("Choose admin or staff.");
  return { email, password, role };
}

const CHARS = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** A random 12-character password without look-alike characters (no 0/O, 1/l/I). */
export function generatePassword(random: (max: number) => number = secureRandom): string {
  let out = "";
  for (let i = 0; i < 12; i++) out += CHARS[random(CHARS.length)];
  return out;
}

function secureRandom(max: number): number {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / max) * max;
  do crypto.getRandomValues(buf);
  while ((buf[0] as number) >= limit);
  return (buf[0] as number) % max;
}

/** The message the admin copies into WhatsApp. It holds only the site, email and password. */
export function inviteMessage(p: {
  site: string;
  email: string;
  password: string;
  role: TeamRole;
}): string {
  return [
    "You are invited to the Edgy Outfit Finance Hub.",
    `Open: ${p.site}`,
    `Email: ${p.email}`,
    `Password: ${p.password}`,
    `Access: ${p.role}`,
    "Please change your password after you sign in (the person icon at the top).",
  ].join("\n");
}
