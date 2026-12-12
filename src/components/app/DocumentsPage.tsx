import { useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, Eye, FileText, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useFinance, useMyRoles, useTable } from "@/lib/data";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable-client";
import { deleteDocumentFn, uploadDocumentFn } from "@/lib/documents.functions";
import { NativeSelect } from "./CrudPage";
import type { Tables } from "@/integrations/supabase/types";

export function DocumentsPage() {
  const docs = useTable("documents");
  const finance = useFinance();
  const shareTxs = useTable("share_transactions");
  const roles = useMyRoles();
  const { data: session } = lovable.auth.useSession();
  const admin = roles.data?.some((r) => r.user_id === session?.user.id && r.role === "admin");
  const upload = useServerFn(uploadDocumentFn);
  const remove = useServerFn(deleteDocumentFn);
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [linkType, setLinkType] = useState("");
  const [preview, setPreview] = useState<{ url: string; doc: Tables<"documents"> } | null>(null);
  const linked = linkType === "orders" ? finance.data?.orders.map((r) => ({ id: r.id, label: r.order_no }))
    : linkType === "expenses" ? finance.data?.expenses.map((r) => ({ id: r.id, label: `${r.expense_date} · ${r.category} · ${r.amount}` }))
    : linkType === "dues" ? finance.data?.dues.map((r) => ({ id: r.id, label: `${r.person} · ${r.due_type}` }))
    : linkType === "share_transactions" ? shareTxs.data?.map((r) => ({ id: r.id, label: `${r.tx_date} · ${r.tx_type} · ${r.shares} shares` }))
    : finance.data?.inventory.map((r) => ({ id: r.id, label: `${r.purchase_date} · ${r.product_name}` }));
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    try {
      await upload({ data: new FormData(form) });
      form.reset(); setLinkType("");
      await qc.invalidateQueries({ queryKey: ["table", "documents"] });
      toast.success("Document uploaded.");
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  }
  async function open(doc: Tables<"documents">, download = false) {
    try {
      if (download) {
        const { data, error } = await supabase.storage.from("documents").download(doc.storage_path);
        if (error) throw error;
        const url = URL.createObjectURL(data); const a = document.createElement("a");
        a.href = url; a.download = doc.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        // Fetched through the signed-in session (access re-checked on every view), not a shareable link.
        const { data, error } = await supabase.storage.from("documents").download(doc.storage_path);
        if (error) throw error;
        const url = URL.createObjectURL(data.type ? data : new Blob([data], { type: doc.mime_type ?? "" }));
        setPreview((old) => { if (old) URL.revokeObjectURL(old.url); return { url, doc }; });
      }
    } catch (e) { toast.error((e as Error).message); }
  }
  async function del(id: string) {
    if (!confirm("Delete this document permanently?")) return;
    setBusy(true);
    try { await remove({ data: { id } }); await qc.invalidateQueries({ queryKey: ["table", "documents"] }); toast.success("Document deleted."); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  }
  const rows = (docs.data ?? []).filter((r) => (!category || r.category === category) && `${r.name} ${r.category} ${r.linked_ref ?? ""}`.toLowerCase().includes(query.toLowerCase())).sort((a,b) => b.created_at.localeCompare(a.created_at));
  return <section className="space-y-6">
    <h1 className="text-2xl font-semibold">Documents</h1>
    <form onSubmit={(e) => void submit(e)} className="grid gap-3 border-y border-border py-5 sm:grid-cols-2 lg:grid-cols-4">
      <label className="space-y-2 text-sm">File<input ref={input} name="file" type="file" required accept=".pdf,.png,.jpg,.jpeg,.xlsx" className="block w-full text-xs text-muted-foreground file:mr-2 file:rounded-md file:border-0 file:bg-secondary file:p-2 file:text-foreground" /></label>
      <label className="space-y-2 text-sm">Category<Input name="category" required defaultValue="General" maxLength={80} /></label>
      <label className="space-y-2 text-sm">Link to<NativeSelect name="linked_type" className="w-full" value={linkType} onChange={(e) => setLinkType(e.target.value)}><option value="">No linked record</option><option value="orders">Order</option><option value="expenses">Expense</option><option value="inventory_purchases">Inventory purchase</option><option value="dues">Due</option><option value="share_transactions">Share record</option></NativeSelect></label>
      {linkType && <label className="space-y-2 text-sm">Record<NativeSelect name="linked_ref" required className="w-full"><option value="">Choose record</option>{linked?.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</NativeSelect></label>}
      <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-4"><Button disabled={busy} type="submit"><Upload className="size-4" />{busy ? "Uploading…" : "Upload document"}</Button><span className="text-xs text-muted-foreground">PDF, PNG, JPEG, XLSX · up to 20 MB</span></div>
    </form>
    <div className="flex flex-wrap gap-3"><Input className="min-w-48 flex-1" aria-label="Search documents" placeholder="Search documents…" value={query} onChange={(e) => setQuery(e.target.value)} /><NativeSelect aria-label="Document category" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">All categories</option>{Array.from(new Set(docs.data?.map((r) => r.category))).map((c) => <option key={c}>{c}</option>)}</NativeSelect></div>
    {docs.error && <p role="alert" className="text-destructive">{docs.error.message}</p>}
    {docs.isPending ? <p>Loading documents…</p> : <div className="divide-y divide-border">
      {rows.map((doc) => <article key={doc.id} className="flex items-center gap-3 py-4"><FileText className="size-6 shrink-0 text-primary" /><div className="min-w-0 flex-1"><h2 className="break-words text-sm font-medium">{doc.name}</h2><p className="break-words text-xs text-muted-foreground">{doc.category} · {Math.ceil((doc.size_bytes ?? 0) / 1024)} KB · {doc.created_at.slice(0,10)}{doc.linked_type ? ` · ${doc.linked_type}: ${doc.linked_ref}` : ""}</p></div><div className="flex shrink-0 gap-1"><Button variant="ghost" size="icon" title="Preview document" aria-label={`Preview ${doc.name}`} onClick={() => void open(doc)}><Eye className="size-4" /></Button><Button variant="ghost" size="icon" title="Download document" aria-label={`Download ${doc.name}`} onClick={() => void open(doc,true)}><Download className="size-4" /></Button>{admin && <Button variant="ghost" size="icon" disabled={busy} title="Delete document" aria-label={`Delete ${doc.name}`} onClick={() => void del(doc.id)}><Trash2 className="size-4" /></Button>}</div></article>)}
      {!rows.length && <p className="py-12 text-center text-muted-foreground">No documents found.</p>}
    </div>}
    <Dialog open={preview !== null} onOpenChange={(o) => { if (!o) setPreview((old) => { if (old) URL.revokeObjectURL(old.url); return null; }); }}><DialogContent className="sm:max-w-4xl"><DialogHeader><DialogTitle className="break-words">{preview?.doc.name}</DialogTitle></DialogHeader>{preview && (preview.doc.mime_type?.startsWith("image/") ? <img src={preview.url} alt={preview.doc.name} className="max-h-[65dvh] w-full object-contain" /> : preview.doc.mime_type === "application/pdf" ? <iframe title={preview.doc.name} src={preview.url} className="h-[65dvh] w-full" /> : <div className="py-10 text-center"><p className="mb-4">Preview unavailable for this file type.</p><Button onClick={() => void open(preview.doc,true)}><Download className="size-4" />Download</Button></div>)}</DialogContent></Dialog>
  </section>;
}