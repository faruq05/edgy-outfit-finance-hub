import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

type Doc = Tables<"documents">;

/** Opens or downloads a saved document. Render `dialog` once on the page that uses it. */
export function useDocumentView() {
  const [preview, setPreview] = useState<{ url: string; doc: Doc } | null>(null);
  async function open(doc: Doc, download = false) {
    try {
      // Fetched through the signed-in session (access re-checked on every view), not a shareable link.
      const { data, error } = await supabase.storage.from("documents").download(doc.storage_path);
      if (error) throw error;
      if (download) {
        const url = URL.createObjectURL(data); const a = document.createElement("a");
        a.href = url; a.download = doc.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        const url = URL.createObjectURL(data.type ? data : new Blob([data], { type: doc.mime_type ?? "" }));
        setPreview((old) => { if (old) URL.revokeObjectURL(old.url); return { url, doc }; });
      }
    } catch (e) { toast.error((e as Error).message); }
  }
  const dialog = <Dialog open={preview !== null} onOpenChange={(o) => { if (!o) setPreview((old) => { if (old) URL.revokeObjectURL(old.url); return null; }); }}><DialogContent className="sm:max-w-4xl"><DialogHeader><DialogTitle className="break-words">{preview?.doc.name}</DialogTitle></DialogHeader>{preview && (preview.doc.mime_type?.startsWith("image/") ? <img src={preview.url} alt={preview.doc.name} className="max-h-[65dvh] w-full object-contain" /> : preview.doc.mime_type === "application/pdf" ? <iframe title={preview.doc.name} src={preview.url} className="h-[65dvh] w-full" /> : <div className="py-10 text-center"><p className="mb-4">Preview unavailable for this file type.</p><Button onClick={() => void open(preview.doc, true)}><Download className="size-4" />Download</Button></div>)}</DialogContent></Dialog>;
  return { open, dialog };
}
