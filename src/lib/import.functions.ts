import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";
import type { WorkbookPayload } from "./excel-import";

export interface ImportResult {
  inserted: number;
  updated: number;
  skipped: number;
  summary: Record<string, { inserted: number; updated: number }>;
  /** Sheets a staff import left out because only administrators may change them. */
  admin_only_skipped?: string[];
}

export const importWorkbookFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { fileName: string; payload: WorkbookPayload }) => {
    if (!input.fileName || input.fileName.length > 255) throw new Error("A valid file name is required.");
    if (!input.payload || !Array.isArray(input.payload.issues)) throw new Error("The workbook payload is invalid.");
    return input;
  })
  .handler(async ({ data, context }): Promise<ImportResult> => {
    const { data: result, error } = await context.supabase.rpc("import_workbook", {
      _file_name: data.fileName,
      _payload: data.payload as unknown as Json,
    });
    if (error) throw new Error(error.message);
    return result as unknown as ImportResult;
  });
