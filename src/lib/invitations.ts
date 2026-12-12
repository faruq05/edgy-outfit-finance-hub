export interface InviteUser {
  email?: string | null;
  emailVerified?: boolean | null;
}

export interface PendingInvite {
  id: string;
  email: string;
  role: "admin" | "staff";
  used_at: string | null;
}

const normalize = (email: string) => email.trim().toLowerCase();

/**
 * Which unused invitations a signing-in user may claim. Only a provider-verified email counts, and it
 * must equal the invited address exactly (case-insensitive). No wildcard or partial matching.
 */
export function claimableInvites<T extends PendingInvite>(user: InviteUser, invites: T[]): T[] {
  if (!user.email || user.emailVerified !== true) return [];
  const email = normalize(user.email);
  return invites.filter((i) => i.used_at === null && normalize(i.email) === email);
}
