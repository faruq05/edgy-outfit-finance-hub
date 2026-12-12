import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { validateDocument } from "./documents";

export const uploadDocumentFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: FormData) => input)
  .handler(async ({ data, context }) => {
    const { data: member, error: roleError } = await context.supabase.rpc("is_member", { _user_id: context.userId });
    if (roleError || !member) throw new Error("Team access is required.");
    const file = data.get("file");
    if (!(file instanceof File)) throw new Error("Choose a document.");
    const mime = await validateDocument(file);
    const category = String(data.get("category") ?? "General").trim();
    if (!category || category.length > 80 || file.name.length > 255) throw new Error("Invalid document name or category.");
    const linkedType = String(data.get("linked_type") ?? "");
    const linkedRef = String(data.get("linked_ref") ?? "");
    const allowed = ["orders", "expenses", "inventory_purchases", "dues", "share_transactions"] as const;
    const table = allowed.find((t) => t === linkedType);
    if (linkedType && (!table || !linkedRef)) throw new Error("Choose a linked record.");
    if (table) {
      const { data: row, error } = await context.supabase.from(table).select("id").eq("id", linkedRef).maybeSingle();
      if (error || !row) throw new Error("The linked record is unavailable.");
    }
    const path = `${context.userId}/${crypto.randomUUID()}.${file.name.split(".").pop()?.toLowerCase()}`;
    const { error: uploadError } = await context.supabase.storage.from("documents").upload(path, file, { contentType: mime, upsert: false });
    if (uploadError) throw new Error(uploadError.message);
    const { error } = await context.supabase.from("documents").insert({
      name: file.name, category, storage_path: path, mime_type: mime, size_bytes: file.size,
      uploaded_by: context.userId, linked_type: table ?? null, linked_ref: linkedRef || null,
    });
    if (error) {
      // Remove the object just uploaded by this verified member. Privileged cleanup is used only where the
      // host has the service key (Lovable hosting); elsewhere, cleanup runs as the member and may be refused.
      try {
        if (process.env["SUPABASE_SERVICE_ROLE_KEY"]) {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          await supabaseAdmin.storage.from("documents").remove([path]);
        } else {
          await context.supabase.storage.from("documents").remove([path]);
        }
      } catch (cleanupError) {
        console.warn("Could not remove the orphaned upload", cleanupError);
      }
      throw new Error(error.message);
    }
    return { name: file.name };
  });

export const deleteDocumentFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => input)
  .handler(async ({ data, context }) => {
    const { data: admin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!admin) throw new Error("Only administrators can delete documents.");
    const { data: doc, error } = await context.supabase.from("documents").select("storage_path").eq("id", data.id).single();
    if (error) throw new Error(error.message);
    const { error: storageError } = await context.supabase.storage.from("documents").remove([doc.storage_path]);
    if (storageError) throw new Error(storageError.message);
    const { error: deleteError } = await context.supabase.from("documents").delete().eq("id", data.id);
    if (deleteError) throw new Error(deleteError.message);
    return { deleted: true };
  });