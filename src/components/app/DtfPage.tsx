import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { useTable } from "@/lib/data";
import { RecordsPage } from "./RecordsPage";
import type { Field } from "./CrudPage";

const typeFields: Field[] = [
  { key: "name", label: "Size / type", type: "text", required: true },
  { key: "sort", label: "Order", type: "number" },
  { key: "is_active", label: "Active", type: "bool" },
];

const selectClass = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm";
const today = () => new Date().toISOString().slice(0, 10);

function useDtfStock() {
  return useQuery({
    queryKey: ["table", "__dtf_stock"],
    queryFn: async () => {
      const { data, error } = await supabase.from("dtf_stock").select("*");
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border bg-card p-4 space-y-3">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function run(label: string, p: PromiseLike<{ error: { message: string } | null }>, after: () => void) {
  return p.then(({ error }) => {
    if (error) toast.error(`${label}: ${error.message}`);
    else {
      toast.success(`${label} saved.`);
      after();
    }
  });
}

export function DtfPage() {
  const types = useTable("dtf_types");
  const stock = useDtfStock();
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["table"] });
  const activeTypes = (types.data ?? []).filter((t) => t.is_active);

  return (
    <div className="space-y-6">
      <Block title="Stock by size / type">
        {stock.data?.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-muted-foreground"><th className="py-1">Size / type</th><th>Pieces left</th><th>Value (BDT)</th><th>Average cost</th></tr></thead>
              <tbody>
                {stock.data.map((r) => (
                  <tr key={r.dtf_type_id ?? r.name} className="border-t">
                    <td className="py-1">{r.name}</td>
                    <td>{r.quantity ?? 0}</td>
                    <td>{Number(r.value ?? 0).toFixed(2)}</td>
                    <td>{r.quantity ? (Number(r.value ?? 0) / Number(r.quantity)).toFixed(2) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Add a size / type below, then record a purchase batch.</p>
        )}
      </Block>

      <RecordsPage table="dtf_types" title="DTF sizes and types" fields={typeFields} defaults={{ sort: 0, is_active: true }} />

      <AdjustForm types={activeTypes} onSaved={refresh} />
      <BatchForm types={activeTypes} onSaved={refresh} />
      <UsageForm types={activeTypes} onSaved={refresh} />
      <SaleForm types={activeTypes} onSaved={refresh} />
    </div>
  );
}

function BatchForm({ types, onSaved }: { types: { id: string; name: string }[]; onSaved: () => void }) {
  const [code, setCode] = useState("");
  const [date, setDate] = useState(today());
  const [meters, setMeters] = useState("");
  const [amount, setAmount] = useState("");
  const [account, setAccount] = useState("1000");
  const [supplier, setSupplier] = useState("");
  const [qty, setQty] = useState<Record<string, string>>({});
  const [cost, setCost] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const lines = types
      .map((t) => ({ dtf_type_id: t.id, quantity: Number(qty[t.id] || 0), unit_cost: Number(cost[t.id] || 0) }))
      .filter((l) => l.quantity > 0);
    if (!lines.length) {
      toast.error("Enter a quantity for at least one size / type.");
      return;
    }
    setBusy(true);
    await run("DTF batch", supabase.rpc("record_dtf_batch", {
      _batch_code: code,
      _date: date,
      _total_meters: Number(meters || 0),
      _total_amount: Number(amount || 0),
      _credit_account: account,
      _is_opening: false,
      _supplier: supplier || null,
      _note: null,
      _lines: lines,
    }), () => { setCode(""); setQty({}); setCost({}); setAmount(""); setMeters(""); onSaved(); });
    setBusy(false);
  }

  return (
    <Block title="Record a DTF purchase (uses cash or creates a payable)">
      <form onSubmit={submit} className="space-y-3">
        <div className="grid gap-3 md:grid-cols-4">
          <Input placeholder="Batch ID" value={code} onChange={(e) => setCode(e.target.value)} required />
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          <Input type="number" placeholder="Total meters" value={meters} onChange={(e) => setMeters(e.target.value)} />
          <Input type="number" placeholder="Total purchase amount (BDT)" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          <select className={selectClass} value={account} onChange={(e) => setAccount(e.target.value)} >
            <option value="1000">Paid from: Cash in Hand</option>
            <option value="1010">Paid from: Bank</option>
            <option value="1020">Paid from: bKash</option>
            <option value="1030">Paid from: Nagad</option>
            <option value="1040">Paid from: Rocket</option>
            <option value="2000">On credit: Supplier payable</option>
          </select>
          <Input placeholder="Supplier" value={supplier} onChange={(e) => setSupplier(e.target.value)} />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-muted-foreground"><th className="py-1">Size / type</th><th>Pieces</th><th>Unit cost (BDT)</th></tr></thead>
            <tbody>
              {types.map((t) => (
                <tr key={t.id} className="border-t">
                  <td className="py-1">{t.name}</td>
                  <td><Input type="number" min={0} value={qty[t.id] ?? ""} onChange={(e) => setQty({ ...qty, [t.id]: e.target.value })} /></td>
                  <td><Input type="number" min={0} value={cost[t.id] ?? ""} onChange={(e) => setCost({ ...cost, [t.id]: e.target.value })} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">Pieces and unit costs are entered by hand. The total of pieces × unit cost must equal the purchase amount.</p>
        <Button type="submit" disabled={busy}>Save batch</Button>
      </form>
    </Block>
  );
}

function UsageForm({ types, onSaved }: { types: { id: string; name: string }[]; onSaved: () => void }) {
  const [type, setType] = useState("");
  const [qty, setQty] = useState("");
  const [cpp, setCpp] = useState("");
  const [date, setDate] = useState(today());
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    await run("DTF usage", supabase.rpc("post_dtf_usage", {
      _type: type,
      _quantity: Number(qty),
      _cost_per_piece: cpp === "" ? null : Number(cpp),
      _date: date,
      _production_ref: ref || null,
    }), () => { setQty(""); setCpp(""); setRef(""); onSaved(); });
    setBusy(false);
  }

  return (
    <Block title="Use DTF in T-shirt production">
      <form onSubmit={submit} className="grid gap-3 md:grid-cols-6">
        <select className={selectClass} value={type} onChange={(e) => setType(e.target.value)} required>
          <option value="">Size / type…</option>
          {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <Input type="number" min={1} placeholder="Pieces used" value={qty} onChange={(e) => setQty(e.target.value)} required />
        <Input type="number" min={0} placeholder="Cost per piece (blank = average)" value={cpp} onChange={(e) => setCpp(e.target.value)} />
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        <Input placeholder="Order / production ref" value={ref} onChange={(e) => setRef(e.target.value)} />
        <Button type="submit" disabled={busy}>Post usage</Button>
      </form>
    </Block>
  );
}

function SaleForm({ types, onSaved }: { types: { id: string; name: string }[]; onSaved: () => void }) {
  const [type, setType] = useState("");
  const [qty, setQty] = useState("");
  const [price, setPrice] = useState("");
  const [cost, setCost] = useState("");
  const [date, setDate] = useState(today());
  const [customer, setCustomer] = useState("");
  const [paid, setPaid] = useState(true);
  const [account, setAccount] = useState("1000");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    await run("DTF sale", supabase.rpc("post_dtf_sale", {
      _type: type,
      _quantity: Number(qty),
      _unit_cost: cost === "" ? null : Number(cost),
      _selling_price: Number(price),
      _date: date,
      _customer: customer || null,
      _paid: paid,
      _paid_account: paid ? account : null,
    }), () => { setQty(""); setPrice(""); setCost(""); setCustomer(""); onSaved(); });
    setBusy(false);
  }

  return (
    <Block title="Sell DTF directly">
      <form onSubmit={submit} className="grid gap-3 md:grid-cols-4">
        <select className={selectClass} value={type} onChange={(e) => setType(e.target.value)} required>
          <option value="">Size / type…</option>
          {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <Input type="number" min={1} placeholder="Pieces sold" value={qty} onChange={(e) => setQty(e.target.value)} required />
        <Input type="number" min={0} placeholder="Selling price per piece" value={price} onChange={(e) => setPrice(e.target.value)} required />
        <Input type="number" min={0} placeholder="Cost per piece (blank = average)" value={cost} onChange={(e) => setCost(e.target.value)} />
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        <Input placeholder="Customer (optional)" value={customer} onChange={(e) => setCustomer(e.target.value)} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} /> Paid now</label>
        <select className={selectClass} value={account} onChange={(e) => setAccount(e.target.value)} disabled={!paid}>
          <option value="1000">Cash in Hand</option>
          <option value="1010">Bank</option>
          <option value="1020">bKash</option>
          <option value="1030">Nagad</option>
          <option value="1040">Rocket</option>
        </select>
        <Button type="submit" disabled={busy}>Post sale</Button>
      </form>
    </Block>
  );
}

function AdjustForm({ types, onSaved }: { types: { id: string; name: string }[]; onSaved: () => void }) {
  const [mode, setMode] = useState<"opening" | "add" | "remove">("opening");
  const [type, setType] = useState("");
  const [qty, setQty] = useState("");
  const [cost, setCost] = useState("");
  const [date, setDate] = useState(today());
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const q = Number(qty);
    if (!(q > 0)) return void toast.error("Enter a quantity of more than zero.");
    setBusy(true);
    await run("DTF stock", supabase.rpc("dtf_adjust", {
      _type: type,
      _date: date,
      _quantity: mode === "remove" ? -q : q,
      _unit_cost: mode === "remove" ? null : Number(cost || 0),
      _is_opening: mode === "opening",
      _note: note || null,
    }), () => { setQty(""); setCost(""); setNote(""); onSaved(); });
    setBusy(false);
  }

  return (
    <Block title="Opening stock and stock adjustments (no cash used)">
      <form onSubmit={submit} className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {([["opening", "Opening stock"], ["add", "Add stock"], ["remove", "Remove stock"]] as const).map(([m, label]) => (
            <Button key={m} type="button" size="sm" variant={mode === m ? "default" : "secondary"} onClick={() => setMode(m)}>{label}</Button>
          ))}
        </div>
        <div className="grid gap-3 md:grid-cols-5">
          <label className="grid gap-1 text-sm"><span className="text-muted-foreground">Size / type</span>
            <select className={selectClass} value={type} onChange={(e) => setType(e.target.value)} required>
              <option value="">Choose…</option>
              {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm"><span className="text-muted-foreground">Pieces</span>
            <Input type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} required />
          </label>
          {mode !== "remove" ? (
            <label className="grid gap-1 text-sm"><span className="text-muted-foreground">Cost per piece (BDT)</span>
              <Input type="number" min={0} step="any" value={cost} onChange={(e) => setCost(e.target.value)} required />
            </label>
          ) : (
            <p className="self-end text-sm text-muted-foreground">Removed at the average cost.</p>
          )}
          <label className="grid gap-1 text-sm"><span className="text-muted-foreground">Date</span>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <label className="grid gap-1 text-sm"><span className="text-muted-foreground">Reason (optional)</span>
            <Input value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        </div>
        <p className="text-xs text-muted-foreground">Opening stock can be entered once per size / type. Stock added or removed here never creates a purchase, never uses cash and never creates a payable.</p>
        <Button type="submit" disabled={busy}>Save</Button>
      </form>
    </Block>
  );
}
