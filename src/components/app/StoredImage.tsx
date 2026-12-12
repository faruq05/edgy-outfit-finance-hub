import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ImagePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { validateImage } from "@/lib/images";

const BUCKET = "documents";

/**
 * Loads a private image through the signed-in session and shows it from a local object URL.
 * No shareable signed link is created, so removing someone's access stops them seeing images at once.
 */
function useSignedUrl(path: string | null | undefined) {
  const blob = useQuery({
    queryKey: ["private-image", path],
    enabled: Boolean(path),
    staleTime: 5 * 60 * 1000,
    gcTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(BUCKET).download(path as string);
      if (error) throw new Error(error.message);
      return data;
    },
  });
  const [url, setUrl] = useState<string | undefined>();
  useEffect(() => {
    if (!blob.data) return setUrl(undefined);
    const next = URL.createObjectURL(blob.data);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob.data]);
  return { data: url, isError: blob.isError };
}

/** Small picture for a table cell; click to see it larger. Shows a dash when there is no image. */
export function ImageThumb({ path, alt }: { path: unknown; alt: string }) {
  const p = typeof path === "string" && path ? path : null;
  const url = useSignedUrl(p);
  const [open, setOpen] = useState(false);
  if (!p) return <span className="text-muted-foreground">—</span>;
  if (!url.data) return <span className="inline-block size-10 rounded-md bg-secondary" aria-label={url.isError ? "Image unavailable" : "Loading image"} />;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`View image of ${alt}`}>
        <img src={url.data} alt={alt} className="size-10 rounded-md border border-border object-cover" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="break-words">{alt}</DialogTitle>
          </DialogHeader>
          <img src={url.data} alt={alt} className="max-h-[70dvh] w-full object-contain" />
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Optional image picker for a form. Uploads to private storage and hands the saved path back. */
export function ImageInput({ value, onChange, alt }: { value: unknown; onChange: (path: string | null) => void; alt: string }) {
  const path = typeof value === "string" && value ? value : null;
  const url = useSignedUrl(path);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const { ext, mime } = await validateImage(file);
      const target = `product-images/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from(BUCKET).upload(target, file, { contentType: mime, upsert: false });
      if (error) throw new Error(error.message);
      onChange(target);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="flex items-center gap-3">
      {path ? (
        url.data ? <img src={url.data} alt={alt} className="size-20 rounded-md border border-border object-cover" /> : <span className="inline-block size-20 rounded-md bg-secondary" />
      ) : (
        <span className="grid size-20 place-items-center rounded-md border border-dashed border-border text-xs text-muted-foreground">No image</span>
      )}
      <div className="flex flex-col gap-2">
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
        <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => input.current?.click()}>
          <ImagePlus className="size-4" /> {busy ? "Uploading…" : path ? "Replace image" : "Add image"}
        </Button>
        {path && (
          <Button type="button" size="sm" variant="ghost" onClick={() => onChange(null)}>
            <Trash2 className="size-4" /> Remove
          </Button>
        )}
        <span className="text-xs text-muted-foreground">Optional · PNG, JPEG or WebP · up to 5 MB</span>
      </div>
    </div>
  );
}
