import { read, utils, SSF } from "xlsx";

export const IMPORT_SECTIONS = [
  "settings", "wallets", "expense_categories", "products", "orders", "inventory",
  "accessories", "assets", "expenses", "dues", "shareholders", "capital",
] as const;

export type ImportSection = (typeof IMPORT_SECTIONS)[number];
export type ImportValue = string | number | boolean | null;
export type ImportRow = Record<string, ImportValue>;
export interface ImportIssue { sheet: string; row: number; message: string }
export interface WorkbookPayload {
  settings: ImportRow[];
  wallets: ImportRow[];
  expense_categories: ImportRow[];
  products: ImportRow[];
  orders: ImportRow[];
  inventory: ImportRow[];
  accessories: ImportRow[];
  assets: ImportRow[];
  expenses: ImportRow[];
  dues: ImportRow[];
  shareholders: ImportRow[];
  capital: ImportRow[];
  issues: ImportIssue[];
  skipped: number;
}

const emptyPayload = (): WorkbookPayload => ({
  settings: [], wallets: [], expense_categories: [], products: [], orders: [], inventory: [],
  accessories: [], assets: [], expenses: [], dues: [], shareholders: [], capital: [], issues: [], skipped: 0,
});

const norm = (value: unknown) => String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
const text = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  const result = String(value).trim();
  return !result || result.startsWith("=") ? null : result;
};
const num = (value: unknown): number | null => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const raw = text(value)?.replace(/[,৳\s]/g, "");
  if (!raw) return null;
  const result = Number(raw);
  return Number.isFinite(result) ? result : null;
};
const bool = (value: unknown) => ["yes", "true", "1"].includes(String(value ?? "").trim().toLowerCase());
const date = (value: unknown): string | null => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value === "number") {
    const parsed = SSF.parse_date_code(value);
    if (parsed) return `${parsed.y}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
  }
  const raw = text(value);
  if (!raw) return null;
  const match = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!match) return null;
  const result = `${match[1]}-${match[2]?.padStart(2, "0")}-${match[3]?.padStart(2, "0")}`;
  return Number.isNaN(new Date(`${result}T00:00:00Z`).getTime()) ? null : result;
};
const id = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
const stamp = () => new Date().toISOString();
const fingerprint = (parts: unknown[]) => parts.map((v) => String(v ?? "").trim().toLowerCase()).join("|");

interface SheetTable { rows: unknown[][]; columns: Map<string, number> }
function table(workbook: ReturnType<typeof read>, name: string): SheetTable | null {
  const sheet = workbook.Sheets[name];
  if (!sheet) return null;
  const rows = utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null });
  const columns = new Map<string, number>();
  (rows[0] ?? []).forEach((value, index) => columns.set(norm(value), index));
  return { rows: rows.slice(1), columns };
}
function cell(t: SheetTable, row: unknown[], ...aliases: string[]) {
  for (const alias of aliases) {
    const index = t.columns.get(norm(alias));
    if (index !== undefined) return row[index];
  }
  return null;
}

export function parseWorkbook(input: ArrayBuffer | Uint8Array): WorkbookPayload {
  const workbook = read(input, { type: input instanceof Uint8Array ? "array" : "array", cellDates: true });
  const out = emptyPayload();
  const seen = new Map<ImportSection, Set<string>>();
  for (const section of IMPORT_SECTIONS) seen.set(section, new Set());
  const issue = (sheet: string, row: number, message: string) => {
    out.issues.push({ sheet, row, message });
    out.skipped += 1;
  };
  const add = (section: ImportSection, key: string, row: ImportRow, sheet: string, rowNumber: number) => {
    if (seen.get(section)?.has(key)) {
      issue(sheet, rowNumber, `Duplicate ${key}; the first occurrence was kept.`);
      return;
    }
    seen.get(section)?.add(key);
    out[section].push({ id: id(), created_at: stamp(), ...row });
  };

  const settings = table(workbook, "Settings");
  const opening = table(workbook, "Opening");
  if (settings) {
    const startMonth = date(settings.rows[0]?.[9]) ?? "2027-01-01";
    out.settings.push({
      id: 1,
      inventory_opening: num(opening?.rows[5]?.[1]) ?? 0,
      accessories_opening: num(opening?.rows[6]?.[1]) ?? 0,
      assets_opening: num(opening?.rows[7]?.[1]) ?? 0,
      receivable_opening: num(opening?.rows[8]?.[1]) ?? 0,
      payable_opening: num(opening?.rows[9]?.[1]) ?? 0,
      prior_net_profit: num(opening?.rows[10]?.[1]) ?? 0,
      start_month: startMonth,
      reminder_days_ahead: 7,
      updated_at: stamp(),
    });
    settings.rows.forEach((row, index) => {
      const wallet = text(row[0]);
      if (wallet) add("wallets", norm(wallet), {
        name: wallet, sort: index + 1, starting_balance: num(opening?.rows[index]?.[1]) ?? 0, correction: 0,
      }, "Settings", index + 2);
      const category = text(row[4]);
      if (category) add("expense_categories", norm(category), { name: category, sort: index + 1 }, "Settings", index + 2);
    });
  } else issue("Settings", 1, "Missing Settings sheet; opening balances and lists were not imported.");

  const products = table(workbook, "Products");
  products?.rows.forEach((row, index) => {
    const name = text(cell(products, row, "Product Name (use this exact name everywhere)", "Product Name"));
    if (!name) return;
    add("products", norm(name), {
      name, sku: text(cell(products, row, "Product Code / SKU")), usual_price: num(cell(products, row, "Usual Selling Price")) ?? 0,
      old_cost: num(cell(products, row, "Cost per piece - OLD stock (only if not bought in this sheet)")) ?? 0,
      earlier_investment: num(cell(products, row, "Earlier investment on this product (optional)")) ?? 0,
    }, "Products", index + 2);
  });

  const customers = table(workbook, "Customers");
  customers?.rows.forEach((row, index) => {
    const orderNo = text(cell(customers, row, "Order No"));
    if (!orderNo && !text(cell(customers, row, "Product"))) return;
    const orderDate = date(cell(customers, row, "Date"));
    const product = text(cell(customers, row, "Product"));
    if (!orderNo || !orderDate || !product) {
      issue("Customers", index + 2, "Order No, a valid Date, and Product are required.");
      return;
    }
    const status = text(cell(customers, row, "Order Status (Delivered = counted)")) ?? "Pending";
    if (!["Delivered", "Pending", "Returned", "Cancelled"].includes(status)) {
      issue("Customers", index + 2, `Unknown order status: ${status}.`);
      return;
    }
    add("orders", norm(orderNo), {
      order_date: orderDate, order_no: orderNo, customer_name: text(cell(customers, row, "Customer Name")),
      phone: text(cell(customers, row, "Phone")), address: text(cell(customers, row, "Address")), product_name: product,
      qty: num(cell(customers, row, "Qty")) ?? 1, unit_price: num(cell(customers, row, "Selling Price (per piece)")) ?? 0,
      delivery_charge: num(cell(customers, row, "Delivery Charge (from customer)")) ?? 0, status,
      payment_received: bool(cell(customers, row, "Payment Received?")), wallet: text(cell(customers, row, "Received In (wallet)")),
      courier_cost: num(cell(customers, row, "Courier / Delivery Cost")) ?? 0,
      design_cost: num(cell(customers, row, "Design Cost")) ?? 0, packaging_cost: num(cell(customers, row, "Packaging Cost")) ?? 0,
      boosting_cost: num(cell(customers, row, "Boosting Cost")) ?? 0, other_cost: num(cell(customers, row, "Other Cost")) ?? 0,
      updated_at: stamp(),
    }, "Customers", index + 2);
  });

  const purchase = (section: "inventory" | "accessories" | "assets", sheetName: string, product: boolean) => {
    const t = table(workbook, sheetName);
    t?.rows.forEach((row, index) => {
      const name = text(cell(t, row, product ? "Product" : sheetName === "Accessories" ? "Item (packet, tape, poly, tag...)" : "Asset (heat press, light ring, website...)"));
      if (!name && !date(cell(t, row, "Date"))) return;
      const purchaseDate = date(cell(t, row, "Date"));
      if (!name || !purchaseDate) {
        issue(sheetName, index + 2, "A valid Date and Product/Item are required.");
        return;
      }
      const qty = num(cell(t, row, product ? "Pieces bought" : "Qty")) ?? 0;
      const amount = product ? num(cell(t, row, "Total amount paid")) ?? 0 : num(cell(t, row, "Rate")) ?? 0;
      const base = {
        purchase_date: purchaseDate, paid_from: text(cell(t, row, "Paid From")), note: text(cell(t, row, "Note")),
        fingerprint: fingerprint([purchaseDate, name, qty, amount, text(cell(t, row, "Paid From")), text(cell(t, row, "Note"))]),
      };
      const values = product
        ? { ...base, product_name: name, pieces: qty, amount }
        : { ...base, item: name, qty, rate: amount };
      add(section, String(base.fingerprint), values, sheetName, index + 2);
    });
  };
  purchase("inventory", "Inventory", true);
  purchase("accessories", "Accessories", false);
  purchase("assets", "Assets", false);

  const expenses = table(workbook, "Expenses");
  expenses?.rows.forEach((row, index) => {
    const expenseDate = date(cell(expenses, row, "Date"));
    const category = text(cell(expenses, row, "Category"));
    if (!expenseDate && !category) return;
    if (!expenseDate || !category) {
      issue("Expenses", index + 2, "A valid Date and Category are required.");
      return;
    }
    const values = {
      expense_date: expenseDate, category, description: text(cell(expenses, row, "Description")),
      amount: num(cell(expenses, row, "Amount")) ?? 0, paid_from: text(cell(expenses, row, "Paid From")),
    };
    const key = fingerprint(Object.values(values));
    add("expenses", key, { ...values, fingerprint: key }, "Expenses", index + 2);
  });

  const dues = table(workbook, "Dues");
  dues?.rows.forEach((row, index) => {
    const person = text(cell(dues, row, "Person"));
    if (!person || person.startsWith("OLD ")) return;
    const created = date(cell(dues, row, "Date"));
    const dueType = text(cell(dues, row, "Type (Receivable = I will get / Payable = I must pay)"));
    if (!created || !dueType || !["Receivable", "Payable"].includes(dueType)) {
      issue("Dues", index + 2, "A valid Date and Due Type (Receivable or Payable) are required.");
      return;
    }
    const values = {
      due_created: created, person, due_type: dueType, reason: text(cell(dues, row, "Reason")),
      amount: num(cell(dues, row, "Amount")) ?? 0, money_moved: bool(cell(dues, row, "Money moved at start? (loan = Yes)")),
      wallet: text(cell(dues, row, "Wallet")), settled: num(cell(dues, row, "Settled so far (type running total)")) ?? 0, due_date: null,
    };
    const key = fingerprint(Object.values(values));
    add("dues", key, { ...values, fingerprint: key }, "Dues", index + 2);
  });

  const shareholders = table(workbook, "Shareholders");
  // The sheet continues below the TOTAL row with notes and the new-investor calculator; none of that is a shareholder.
  let pastShareholderTotal = false;
  shareholders?.rows.forEach((row, index) => {
    const name = text(cell(shareholders, row, "Shareholder Name"));
    if (name?.toUpperCase() === "TOTAL") pastShareholderTotal = true;
    if (!name || pastShareholderTotal) return;
    const share = num(cell(shareholders, row, "Share %")) ?? 0;
    add("shareholders", norm(name), {
      name, initial_investment: num(cell(shareholders, row, "Money put in at start")) ?? 0,
      share_pct: share > 0 && share <= 1 ? share * 100 : share,
    }, "Shareholders", index + 2);
  });

  const capital = table(workbook, "CapitalLog");
  capital?.rows.forEach((row, index) => {
    const entryDate = date(cell(capital, row, "Date"));
    const shareholder = text(cell(capital, row, "Shareholder"));
    if (!entryDate && !shareholder) return;
    const entryType = text(cell(capital, row, "Type (Investment / Withdrawal)"));
    if (!entryDate || !shareholder || !entryType || !["Investment", "Withdrawal"].includes(entryType)) {
      issue("CapitalLog", index + 2, "Date, Shareholder, and Type (Investment or Withdrawal) are required.");
      return;
    }
    const values = {
      entry_date: entryDate, shareholder, entry_type: entryType, amount: num(cell(capital, row, "Amount")) ?? 0,
      wallet: text(cell(capital, row, "Wallet")), note: text(cell(capital, row, "Note")),
    };
    const key = fingerprint(Object.values(values));
    add("capital", key, { ...values, fingerprint: key }, "CapitalLog", index + 2);
  });

  return out;
}

export function sectionCounts(payload: WorkbookPayload) {
  return IMPORT_SECTIONS.map((section) => ({ section, count: payload[section].length }));
}
