import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireAdmin } from "./shares.server";
import type { GuideEntry } from "./guide-content.server";

export type { GuideEntry };

/** The guide is admin-only, so its text is served after a role check instead of being bundled. */
export const getGuideFn = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ pages: GuideEntry[]; blocks: GuideEntry[] }> => {
    await requireAdmin(context.supabase, context.userId);
    const { GUIDE_PAGES, GUIDE_BLOCKS } = await import("./guide-content.server");
    return { pages: GUIDE_PAGES, blocks: GUIDE_BLOCKS };
  });
