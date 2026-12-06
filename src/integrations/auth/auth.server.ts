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
              if (!user.email) return;
              const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
              const { data: invites, error } = await supabaseAdmin
                .from("invitations")
                .select("id, role")
                .ilike("email", user.email)
                .is("used_at", null);
              if (error) throw error;
              for (const inv of invites ?? []) {
                const { error: e1 } = await supabaseAdmin
                  .from("user_roles")
                  .upsert({ user_id: user.id, role: inv.role }, { onConflict: "user_id,role", ignoreDuplicates: true });
                if (e1) throw e1;
                await supabaseAdmin.from("invitations").update({ used_at: new Date().toISOString() }).eq("id", inv.id);
              }
            },
          },
        },
      },
    });
  }
  return instance;
}
