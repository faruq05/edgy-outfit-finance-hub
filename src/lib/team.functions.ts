import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { validateNewMember } from "./team";

/**
 * Admin-only. Creates a confirmed account with the email and password the admin typed, and gives it the
 * chosen role. Nothing is emailed; the admin shares the details. The password is stored only as the
 * backend's own password hash and is never logged or returned.
 */
export const createTeamMemberFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => validateNewMember(input))
  .handler(async ({ data, context }) => {
    const { data: admin, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError || !admin) throw new Error("Only administrators can create team accounts.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
    });
    if (error || !created.user) {
      const m = (error?.message ?? "").toLowerCase();
      if (m.includes("already") || m.includes("registered") || m.includes("exists")) {
        throw new Error(
          "This email already has an account. Use Reset password for that person instead.",
        );
      }
      throw new Error("Could not create the account. Check the email and password and try again.");
    }
    const { error: grantError } = await supabaseAdmin
      .from("user_roles")
      .upsert(
        { user_id: created.user.id, role: data.role },
        { onConflict: "user_id,role", ignoreDuplicates: true },
      );
    if (grantError) {
      // Do not leave an account with no role behind.
      await supabaseAdmin.auth.admin.deleteUser(created.user.id);
      throw new Error("Could not set the role, so the account was not created. Try again.");
    }
    return { email: data.email, role: data.role };
  });

/** Admin-only. Sets a new password for an existing team member. */
export const resetTeamPasswordFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    const v = (input ?? {}) as Record<string, unknown>;
    const email = typeof v["email"] === "string" ? v["email"].trim().toLowerCase() : "";
    const password = typeof v["password"] === "string" ? v["password"] : "";
    if (!email) throw new Error("Enter the member's email.");
    if (password.length < 8 || password.length > 72)
      throw new Error("The password needs 8 to 72 characters.");
    return { email, password };
  })
  .handler(async ({ data, context }) => {
    const { data: admin, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError || !admin) throw new Error("Only administrators can reset passwords.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Only accounts that already hold a team role can be reset, so this can never touch other accounts.
    const { data: users, error: listError } = await supabaseAdmin.auth.admin.listUsers({
      perPage: 1000,
    });
    if (listError) throw new Error("Could not look up the account.");
    const target = users.users.find((u) => u.email?.toLowerCase() === data.email);
    if (!target) throw new Error("No account with this email.");
    const { data: roles, error: rolesError } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", target.id);
    if (rolesError || !roles?.length) throw new Error("That account is not on the team.");
    const { error } = await supabaseAdmin.auth.admin.updateUserById(target.id, {
      password: data.password,
    });
    if (error) throw new Error("Could not change the password. Try again.");
    return { email: data.email };
  });

/** Admin-only. Removes a team member: clears their roles and deletes the sign-in account. Not yourself. */
export const removeTeamMemberFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    const v = (input ?? {}) as Record<string, unknown>;
    const email = typeof v["email"] === "string" ? v["email"].trim().toLowerCase() : "";
    if (!email) throw new Error("Enter the member's email.");
    return { email };
  })
  .handler(async ({ data, context }) => {
    const { data: admin, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError || !admin) throw new Error("Only administrators can remove team members.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: users, error: listError } = await supabaseAdmin.auth.admin.listUsers({
      perPage: 1000,
    });
    if (listError) throw new Error("Could not look up the account.");
    const target = users.users.find((u) => u.email?.toLowerCase() === data.email);
    if (!target) throw new Error("No account with this email.");
    if (target.id === context.userId) throw new Error("You can't remove your own account.");

    const { error: rolesError } = await supabaseAdmin
      .from("user_roles")
      .delete()
      .eq("user_id", target.id);
    if (rolesError) throw new Error("Could not remove their roles. Nothing was deleted.");
    const { error } = await supabaseAdmin.auth.admin.deleteUser(target.id);
    if (error)
      throw new Error("Could not delete the account. Their roles were removed; try again.");
    return { email: data.email };
  });
