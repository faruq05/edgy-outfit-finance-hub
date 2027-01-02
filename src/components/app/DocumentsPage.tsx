import { useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, Eye, FileText, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useMyRoles, useTable } from "@/lib/data";
import { useSession } from "@/lib/auth";
import { deleteDocumentFn, uploadDocumentFn } from "@/lib/documents.functions";
import { NativeSelect } from "@/components/v3/kit";
import { useDocumentView } from "./DocumentView";

export function DocumentsPage() {
  const docs = useTable("documents");
  const orders = useTable("orders");
  const exps = useTable("expenses");
  const pays = useTable("payables");
  const invs = useTable("investments");
  const stk = useTable("stock_entries");
  const roles = useMyRoles();
  const { data: session } = useSession();
  const admin = roles.data?.some((r) => r.user_id === session?.user.id && r.role === "admin");
  const upload = useServerFn(uploadDocumentFn);
  const remove = useServerFn(deleteDocumentFn);
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [linkType, setLinkType] = useState("");
  const view = useDocumentView();
  const linked = linkType === "orders" ? orders.data?.map((r) => ({ id: r.id, label: r.order_no }))
    : linkType === "expenses" ? exps.data?.map((r) => ({ id: r.id, label: `${r.expense_date} · ${r.category} · ${r.amount}` }))
    : linkType === "payables" ? pays.data?.map((r) => ({ id: r.id, label: `${r.party_name} · ${r.kind}` }))
    : linkType === "investments" ? invs.data?.map((r) => ({ id: r.id, label: `${r.inv_date} · ${r.txn_no}` }))
    : stk.data?.map((r) => ({ id: r.id, label: `${r.entry_date} · ${r.txn_no}` }));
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
      <label className="space-y-2 text-sm">Link to<NativeSelect name="linked_type" className="w-full" value={linkType} onChange={(e) => setLinkType(e.target.value)}><option value="">No linked record</option><option value="orders">Order</option><option value="expenses">Expense</option><option value="stock_entries">Stock entry</option><option value="payables">Payable</option><option value="investments">Shareholder investment</option></NativeSelect></label>
      {linkType && <label className="space-y-2 text-sm">Record<NativeSelect name="linked_ref" required className="w-full"><option value="">Choose record</option>{linked?.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</NativeSelect></label>}
      <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-4"><Button disabled={busy} type="submit"><Upload className="size-4" />{busy ? "Uploading…" : "Upload document"}</Button><span className="text-xs text-muted-foreground">PDF, PNG, JPEG, XLSX · up to 20 MB</span></div>
    </form>
    <div className="flex flex-wrap gap-3"><Input className="min-w-48 flex-1" aria-label="Search documents" placeholder="Search documents…" value={query} onChange={(e) => setQuery(e.target.value)} /><NativeSelect aria-label="Document category" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">All categories</option>{Array.from(new Set(docs.data?.map((r) => r.category))).map((c) => <option key={c}>{c}</option>)}</NativeSelect></div>
    {docs.error && <p role="alert" className="text-destructive">{docs.error.message}</p>}
    {docs.isPending ? <p>Loading documents…</p> : <div className="divide-y divide-border">
      {rows.map((doc) => <article key={doc.id} className="flex items-center gap-3 py-4"><FileText className="size-6 shrink-0 text-primary" /><div className="min-w-0 flex-1"><h2 className="break-words text-sm font-medium">{doc.name}</h2><p className="break-words text-xs text-muted-foreground">{doc.category} · {Math.ceil((doc.size_bytes ?? 0) / 1024)} KB · {doc.created_at.slice(0,10)}{doc.linked_type ? ` · ${doc.linked_type}: ${doc.linked_ref}` : ""}</p></div><div className="flex shrink-0 gap-1"><Button variant="ghost" size="icon" title="Preview document" aria-label={`Preview ${doc.name}`} onClick={() => void view.open(doc)}><Eye className="size-4" /></Button><Button variant="ghost" size="icon" title="Download document" aria-label={`Download ${doc.name}`} onClick={() => void view.open(doc, true)}><Download className="size-4" /></Button>{admin && <Button variant="ghost" size="icon" disabled={busy} title="Delete document" aria-label={`Delete ${doc.name}`} onClick={() => void del(doc.id)}><Trash2 className="size-4" /></Button>}</div></article>)}
      {!rows.length && <p className="py-12 text-center text-muted-foreground">No documents found.</p>}
    </div>}
    {view.dialog}
  </section>;
}