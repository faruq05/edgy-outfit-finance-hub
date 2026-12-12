// Email one-time-code sign-in through the project's own Supabase Auth.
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

/** Sends a one-time code to the email. A new address gets an account too; access still needs an invitation. */
export async function sendLoginCode(email: string) {
  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim(),
    options: { shouldCreateUser: true },
  });
  return { error: error ? friendlyAuthError(error.message) : null };
}

/** Checks the 6-digit code from the email and signs the person in. */
export async function verifyLoginCode(email: string, code: string) {
  const { error } = await supabase.auth.verifyOtp({
    email: email.trim(),
    token: code.trim(),
    type: "email",
  });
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
  if (m.includes("logins are disabled") || m.includes("provider is disabled"))
    return "This backend has email sign-in turned off. Point the app at your own Supabase project (see DEPLOYMENT.md).";
  if (
    m.includes("signups not allowed") ||
    m.includes("signup is disabled") ||
    m.includes("sign-ups")
  )
    return "New sign-ups are turned off on the backend. Turn on Allow new users to sign up in Supabase Authentication settings.";
  if (m.includes("token has expired") || (m.includes("invalid") && m.includes("otp")))
    return "That code is wrong or has expired. Ask for a new code.";
  if (m.includes("rate limit") || m.includes("too many") || m.includes("security purposes"))
    return "Too many attempts. Wait a minute and try again.";
  return message;
}
