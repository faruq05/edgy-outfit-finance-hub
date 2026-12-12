// Created by the Lovable Auth integration. Edit to tune SDK options; it is
// only re-created when deleted.
import { createAuthServer, type AuthServer } from "@lovable.dev/lovable-auth-js/server";

import { AUTH_SETUP } from "@/integrations/auth/setup";

let instance: AuthServer | null = null;

export function getAuth(): AuthServer {
  if (!instance) {
    instance = createAuthServer({
      setup: AUTH_SETUP,
      trustRequestOrigin: true,
      errorURL: "/",
      hooks: {
        session: {
          create: {
            before: async ({ user }) => {
              // Grant roles from unused invitations; a used invitation never grants again.
              // Only a provider-verified email that exactly matches the invited address can claim one.
              if (!user.email || user.emailVerified !== true) return;
              const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
              const { claimableInvites } = await import("@/lib/invitations");
              const { data: invites, error } = await supabaseAdmin
                .from("invitations")
                .select("id, email, role, used_at")
                .is("used_at", null);
              if (error) throw error;
              for (const inv of claimableInvites(user, invites ?? [])) {
                // Mark it used first, and only if it is still unused, so one invitation grants once.
                const { data: claimed, error: e0 } = await supabaseAdmin
                  .from("invitations")
                  .update({ used_at: new Date().toISOString() })
                  .eq("id", inv.id)
                  .is("used_at", null)
                  .select("id");
                if (e0) throw e0;
                if (!claimed?.length) continue;
                const { error: e1 } = await supabaseAdmin
                  .from("user_roles")
                  .upsert({ user_id: user.id, role: inv.role }, { onConflict: "user_id,role", ignoreDuplicates: true });
                if (e1) throw e1;
              }
            },
          },
        },
      },
    });
  }
  return instance;
}
