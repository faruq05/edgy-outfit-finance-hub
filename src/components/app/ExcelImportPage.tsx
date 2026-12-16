import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, FileSpreadsheet, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { importWorkbookFn, type ImportResult } from "@/lib/import.functions";
import { parseWorkbook, sectionCounts, type WorkbookPayload } from "@/lib/excel-import";
import { buildImportTemplate } from "@/lib/excel-template";
import { HistoryPage } from "./RecordsPage";

const labels: Record<string, string> = {
  settings: "Opening settings",
  wallets: "Wallets",
  expense_categories: "Expense categories",
  products: "Products",
  orders: "Orders",
  inventory: "Inventory purchases",
  accessories: "Accessory purchases",
  assets: "Asset purchases",
  expenses: "Expenses",
  dues: "Dues",
  shareholders: "Shareholders",
  capital: "Capital entries",
};

export function ExcelImportPage() {
  const input = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [payload, setPayload] = useState<WorkbookPayload | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);

  const choose = async (selected: File | undefined) => {
    if (!selected) return;
    if (selected.size > 5 * 1024 * 1024) {
      toast.error("Choose an Excel file smaller than 5 MB.");
      return;
    }
    if (!/\.(xlsx|xls)$/i.test(selected.name)) {
      toast.error("Choose an .xlsx or .xls workbook.");
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const parsed = parseWorkbook(await selected.arrayBuffer());
      setFile(selected);
      setPayload(parsed);
      if (!sectionCounts(parsed).some((s) => s.count > 0))
        toast.warning("No importable records were found.");
    } catch (error) {
      toast.error(`Could not read workbook: ${(error as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const downloadTemplate = () => {
    const bytes = buildImportTemplate();
    const blob = new Blob([bytes], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "edgy-outfit-import-template.xlsx";
    a.click();
    URL.revokeObjectURL(url);
  };

  const commit = async () => {
    if (!file || !payload) return;
    setBusy(true);
    try {
      const saved = await importWorkbookFn({ data: { fileName: file.name, payload } });
      setResult(saved);
      setPayload(null);
      setFile(null);
      if (input.current) input.current.value = "";
      await queryClient.invalidateQueries({ queryKey: ["table"] });
      toast.success(`Import complete: ${saved.inserted} added, ${saved.updated} updated.`);
      if (saved.admin_only_skipped?.length)
        toast.warning(`Skipped admin-only sheets: ${saved.admin_only_skipped.join(", ")}.`);
    } catch (error) {
      toast.error(`Import was not saved: ${(error as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-10">
      <section className="space-y-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Excel import</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Preview and validate your Edgy Outfit workbook before changing any records.
          </p>
        </div>
        <div className="rounded-xl border border-dashed border-border bg-card p-6 text-center">
          <FileSpreadsheet className="mx-auto size-9 text-primary" />
          <h2 className="mt-3 font-medium">Choose your tracker workbook</h2>
          <p className="mx-auto mt-1 max-w-xl text-sm text-muted-foreground">
            Supports the supplied Settings, Opening, Customers, Products, purchases, Expenses, Dues,
            Shareholders, and CapitalLog sheets. Formulas are recalculated by the app.
          </p>
          <input
            ref={input}
            type="file"
            accept=".xlsx,.xls"
            className="hidden"
            onChange={(e) => void choose(e.target.files?.[0])}
          />
          <Button className="mt-4" disabled={busy} onClick={() => input.current?.click()}>
            <Upload className="size-4" />
            {busy ? "Processing…" : "Select workbook"}
          </Button>
          <Button className="mt-4 ml-2" variant="outline" onClick={downloadTemplate}>
            <FileSpreadsheet className="size-4" />
            Download template
          </Button>
          <p className="mt-2 text-xs text-muted-foreground">.xlsx or .xls, up to 5 MB</p>
        </div>

        {payload && file && (
          <div className="space-y-4 rounded-xl border border-primary/40 bg-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold">Import preview</h2>
                <p className="text-sm text-muted-foreground">
                  {file.name} · {payload.skipped} row(s) skipped
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Clear preview"
                onClick={() => {
                  setPayload(null);
                  setFile(null);
                }}
              >
                <X className="size-4" />
              </Button>
            </div>
            <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {sectionCounts(payload).map(({ section, count }) => (
                <div key={section} className="rounded-lg bg-secondary p-3 text-sm">
                  <span className="text-muted-foreground">{labels[section]}</span>
                  <strong className="ml-2">{count}</strong>
                </div>
              ))}
            </div>
            {payload.issues.length > 0 && (
              <div className="max-h-56 overflow-auto rounded-lg border border-warning/40 p-3 text-sm">
                <p className="mb-2 flex items-center gap-2 font-medium text-warning">
                  <AlertCircle className="size-4" />
                  Validation issues
                </p>
                {payload.issues.slice(0, 100).map((issue, index) => (
                  <p key={index} className="py-1 text-muted-foreground">
                    {issue.sheet} row {issue.row}: {issue.message}
                  </p>
                ))}
                {payload.issues.length > 100 && (
                  <p className="py-1">And {payload.issues.length - 100} more…</p>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <Button
                disabled={busy || !sectionCounts(payload).some((s) => s.count > 0)}
                onClick={() => void commit()}
              >
                {busy ? "Saving…" : "Confirm and import"}
              </Button>
              <p className="text-xs text-muted-foreground">
                Existing records with the same order number, name, or fingerprint are updated
                instead of duplicated.
              </p>
            </div>
          </div>
        )}

        {result && (
          <div className="rounded-xl border border-success/40 bg-card p-5">
            <h2 className="flex items-center gap-2 font-semibold text-success">
              <CheckCircle2 className="size-5" />
              Import saved
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {result.inserted} added · {result.updated} updated · {result.skipped} skipped. The
              full entry is available below.
            </p>
            {!!result.admin_only_skipped?.length && (
              <p className="mt-2 text-sm text-warning">
                Not imported because only an administrator can change them:{" "}
                {result.admin_only_skipped.join(", ")}. Saved expenses and accessory or asset
                purchases were also left unchanged.
              </p>
            )}
          </div>
        )}
      </section>
      <HistoryPage
        table="import_logs"
        title="Import history"
        columns={[
          { key: "file_name", label: "File" },
          { key: "inserted", label: "Inserted" },
          { key: "updated", label: "Updated" },
          { key: "skipped", label: "Skipped" },
          { key: "issues", label: "Issues" },
          { key: "created_at", label: "Date" },
        ]}
      />
    </div>
  );
}
