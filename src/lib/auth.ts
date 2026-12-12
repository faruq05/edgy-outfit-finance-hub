// Email + password sign-in through the project's own Supabase Auth. Accounts are created by an admin
// (Settings → Team); nobody can sign themselves up, and no email is ever sent.
// It needs no Lovable-managed secret, so it works on Lovable hosting and on any other host
// (Hostinger) that has the public VITE_SUPABASE_* values.
import { useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export interface AppUser {
  id: string;
  email: string | null;
  name: string | null;
  image: string | null;
}

export interface AppSession {
  user: AppUser;
}

function toAppUser(user: User): AppUser {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
  return {
    id: user.id,
    email: user.email ?? null,
    name: str(meta["full_name"]) ?? str(meta["name"]),
    image: str(meta["avatar_url"]) ?? str(meta["picture"]),
  };
}

function toAppSession(session: Session | null): AppSession | null {
  return session?.user ? { user: toAppUser(session.user) } : null;
}

/** The signed-in session, read in the browser. `isPending` stays true until the browser has checked. */
export function useSession(): { data: AppSession | null; isPending: boolean } {
  const [state, setState] = useState<{ data: AppSession | null; isPending: boolean }>({
    data: null,
    isPending: true,
  });
  useEffect(() => {
    let alive = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (alive) setState({ data: toAppSession(data.session), isPending: false });
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (alive) setState({ data: toAppSession(session), isPending: false });
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);
  return state;
}

/** Current session, for route guards. Always null during server rendering. */
export async function getSession(): Promise<AppSession | null> {
  if (typeof window === "undefined") return null;
  const { data } = await supabase.auth.getSession();
  return toAppSession(data.session);
}

/** Signs in with the email and password the admin created for this person. */
export async function signInWithPassword(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  return { error: error ? friendlyAuthError(error.message) : null };
}

/** Lets a signed-in person choose a new password. */
export async function changePassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password });
  return { error: error ? friendlyAuthError(error.message) : null };
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  return { error: error ? error.message : null };
}

/**
 * Grants the roles of any unused invitation for the signed-in user's email. The database decides:
 * only a confirmed email that exactly matches the invited address can claim, and each invitation
 * grants once (see claim_my_invitations in phase7-supabase-auth.sql).
 */
export async function claimMyInvitations(): Promise<void> {
  const { error } = await supabase.rpc("claim_my_invitations" as never);
  if (error) console.warn("Could not check invitations", error.message);
}

export function friendlyAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return "Wrong email or password.";
  if (m.includes("logins are disabled") || m.includes("provider is disabled"))
    return "This backend has email sign-in turned off. Point the app at your own Supabase project (see DEPLOYMENT.md).";
  if (m.includes("email not confirmed"))
    return "This account is not confirmed yet. Ask the admin to create it again.";
  if (m.includes("password should be") || m.includes("weak"))
    return "Choose a stronger password (at least 8 characters).";
  if (m.includes("same password"))
    return "Choose a password that is different from your current one.";
  if (m.includes("rate limit") || m.includes("too many") || m.includes("security purposes"))
    return "Too many attempts. Wait a minute and try again.";
  return message;
}
