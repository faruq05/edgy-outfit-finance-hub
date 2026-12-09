// Pure business calculations mirroring the Edgy Outfit 2027 workbook formulas.
import type { Tables } from "@/integrations/supabase/types";

export type Order = Tables<"orders">;
export type Product = Tables<"products">;
export type InventoryPurchase = Tables<"inventory_purchases">;
export type AccessoryPurchase = Tables<"accessory_purchases">;
export type AssetPurchase = Tables<"asset_purchases">;
export type Expense = Tables<"expenses">;
export type Due = Tables<"dues">;
export type Shareholder = Tables<"shareholders">;
export type CapitalEntry = Tables<"capital_log">;
export type Wallet = Tables<"wallets">;
export type BusinessSettings = Tables<"business_settings">;
export type ValuationItem = Tables<"valuation_items">;

export interface FinanceData {
  orders: Order[];
  products: Product[];
  inventory: InventoryPurchase[];
  accessories: AccessoryPurchase[];
  assets: AssetPurchase[];
  expenses: Expense[];
  dues: Due[];
  shareholders: Shareholder[];
  capital: CapitalEntry[];
  wallets: Wallet[];
  settings: BusinessSettings | null;
  /** Manual assets and liabilities that no other record covers (loans, furniture, revaluations). */
  valuationItems?: ValuationItem[];
}

const n = (v: number | null | undefined) => Number(v ?? 0) || 0;

export function costPerPiece(productName: string, products: Product[], inventory: InventoryPurchase[]): number {
  const rows = inventory.filter((r) => r.product_name === productName);
  const pieces = rows.reduce((s, r) => s + n(r.pieces), 0);
  const total = rows.reduce((s, r) => s + n(r.amount), 0);
  if (pieces > 0) return total / pieces;
  return n(products.find((p) => p.name === productName)?.old_cost);
}

export interface OrderCalc {
  totalSale: number;
  productCost: number;
  totalCost: number;
  profit: number;
  profitPct: number;
  cashReceived: number;
  pending: number;
}

export function calcOrder(o: Order, cpp: number): OrderCalc {
  const totalSale = n(o.qty) * n(o.unit_price);
  const productCost = n(o.qty) * cpp;
  const totalCost =
    productCost + n(o.courier_cost) + n(o.design_cost) + n(o.packaging_cost) + n(o.boosting_cost) + n(o.other_cost);
  const delivered = o.status === "Delivered";
  const billed = totalSale + n(o.delivery_charge);
  const profit = delivered ? billed - totalCost : 0;
  const profitPct = delivered && billed !== 0 ? profit / billed : 0;
  // Packaging comes out of accessories stock, not out of the received cash.
  const net = billed - n(o.courier_cost) - n(o.design_cost) - n(o.boosting_cost) - n(o.other_cost);
  return {
    totalSale,
    productCost,
    totalCost,
    profit,
    profitPct,
    cashReceived: delivered && o.payment_received ? net : 0,
    pending: delivered && !o.payment_received ? net : 0,
  };
}

export function buildCppMap(d: Pick<FinanceData, "products" | "inventory" | "orders">) {
  const names = new Set([...d.products.map((p) => p.name), ...d.orders.map((o) => o.product_name)]);
  const map = new Map<string, number>();
  for (const name of names) map.set(name, costPerPiece(name, d.products, d.inventory));
  return map;
}

export function orderCalcs(d: Pick<FinanceData, "products" | "inventory" | "orders">) {
  const cpp = buildCppMap(d);
  return d.orders.map((o) => ({ order: o, calc: calcOrder(o, cpp.get(o.product_name) ?? 0) }));
}

export interface DueRow {
  id: string;
  person: string;
  due_type: string;
  amount: number;
  money_moved: boolean;
  wallet: string | null;
  settled: number;
  balance: number;
  status: "Open" | "Settled";
  due_date: string | null;
  virtual?: boolean;
}

export function dueRows(dues: Due[], settings: BusinessSettings | null): DueRow[] {
  const rows: DueRow[] = [];
  const add = (r: Omit<DueRow, "balance" | "status">) => {
    const balance = r.amount - r.settled;
    rows.push({ ...r, balance, status: r.amount > 0 && balance <= 0 ? "Settled" : "Open" });
  };
  if (settings && n(settings.receivable_opening) !== 0)
    add({ id: "opening-recv", person: "OLD DUES (from Opening)", due_type: "Receivable", amount: n(settings.receivable_opening), money_moved: false, wallet: null, settled: 0, due_date: null, virtual: true });
  if (settings && n(settings.payable_opening) !== 0)
    add({ id: "opening-pay", person: "OLD PAYABLE (from Opening)", due_type: "Payable", amount: n(settings.payable_opening), money_moved: false, wallet: null, settled: 0, due_date: null, virtual: true });
  for (const d of dues)
    add({ id: d.id, person: d.person, due_type: d.due_type, amount: n(d.amount), money_moved: d.money_moved, wallet: d.wallet, settled: n(d.settled), due_date: d.due_date });
  return rows;
}

export interface WalletCalc {
  wallet: Wallet;
  starting: number;
  salesIn: number;
  duesIn: number;
  shareholderIn: number;
  inventoryOut: number;
  accessoriesOut: number;
  assetsOut: number;
  expensesOut: number;
  duesOut: number;
  withdrawals: number;
  correction: number;
  balance: number;
}

export function walletCalcs(d: FinanceData): WalletCalc[] {
  const oc = orderCalcs(d);
  const dues = dueRows(d.dues, d.settings);
  return [...d.wallets]
    .sort((a, b) => a.sort - b.sort)
    .map((w) => {
      const sum = <T,>(arr: T[], match: (r: T) => boolean, val: (r: T) => number) =>
        arr.filter(match).reduce((s, r) => s + val(r), 0);
      const salesIn = sum(oc, (r) => r.order.wallet === w.name, (r) => r.calc.cashReceived);
      const duesIn =
        sum(dues, (r) => r.due_type === "Payable" && r.money_moved && r.wallet === w.name, (r) => r.amount) +
        sum(dues, (r) => r.due_type === "Receivable" && r.wallet === w.name, (r) => r.settled);
      const duesOut =
        sum(dues, (r) => r.due_type === "Receivable" && r.money_moved && r.wallet === w.name, (r) => r.amount) +
        sum(dues, (r) => r.due_type === "Payable" && r.wallet === w.name, (r) => r.settled);
      const shareholderIn = sum(d.capital, (r) => r.entry_type === "Investment" && r.wallet === w.name, (r) => n(r.amount));
      const withdrawals = sum(d.capital, (r) => r.entry_type === "Withdrawal" && r.wallet === w.name, (r) => n(r.amount));
      const inventoryOut = sum(d.inventory, (r) => r.paid_from === w.name, (r) => n(r.amount));
      const accessoriesOut = sum(d.accessories, (r) => r.paid_from === w.name, (r) => n(r.qty) * n(r.rate));
      const assetsOut = sum(d.assets, (r) => r.paid_from === w.name, (r) => n(r.qty) * n(r.rate));
      const expensesOut = sum(d.expenses, (r) => r.paid_from === w.name, (r) => n(r.amount));
      const starting = n(w.starting_balance);
      const correction = n(w.correction);
      const balance =
        starting + salesIn + duesIn + shareholderIn - inventoryOut - accessoriesOut - assetsOut - expensesOut - duesOut - withdrawals + correction;
      return { wallet: w, starting, salesIn, duesIn, shareholderIn, inventoryOut, accessoriesOut, assetsOut, expensesOut, duesOut, withdrawals, correction, balance };
    });
}

export interface ProductStat {
  product: Product;
  piecesBought: number;
  totalBought: number;
  costPerPiece: number;
  piecesSold: number;
  salesAmount: number;
  profit: number;
  totalInvested: number;
  recovered: number;
  recoveryPerPiece: number;
  breakEvenPieces: number | null;
  stillToSell: number | null;
  status: "REACHED" | "Not yet" | "";
}

export function productStats(d: Pick<FinanceData, "products" | "inventory" | "orders">): ProductStat[] {
  const oc = orderCalcs(d);
  return d.products.map((p) => {
    const inv = d.inventory.filter((r) => r.product_name === p.name);
    const piecesBought = inv.reduce((s, r) => s + n(r.pieces), 0);
    const totalBought = inv.reduce((s, r) => s + n(r.amount), 0);
    const cpp = piecesBought > 0 ? totalBought / piecesBought : n(p.old_cost);
    const mine = oc.filter((r) => r.order.product_name === p.name);
    const delivered = mine.filter((r) => r.order.status === "Delivered");
    const piecesSold = delivered.reduce((s, r) => s + n(r.order.qty), 0);
    const salesAmount = delivered.reduce((s, r) => s + r.calc.totalSale, 0);
    const profit = mine.reduce((s, r) => s + r.calc.profit, 0);
    const totalInvested = n(p.earlier_investment) + totalBought;
    const recovered = profit + delivered.reduce((s, r) => s + r.calc.productCost, 0);
    const recoveryPerPiece = piecesSold > 0 ? recovered / piecesSold : n(p.usual_price);
    const breakEvenPieces = totalInvested === 0 || recoveryPerPiece <= 0 ? null : Math.ceil(totalInvested / recoveryPerPiece);
    const stillToSell = breakEvenPieces === null ? null : Math.max(0, breakEvenPieces - piecesSold);
    const status = totalInvested === 0 ? "" : recovered >= totalInvested ? "REACHED" : "Not yet";
    return { product: p, piecesBought, totalBought, costPerPiece: cpp, piecesSold, salesAmount, profit, totalInvested, recovered, recoveryPerPiece, breakEvenPieces, stillToSell, status };
  });
}

const inMonth = (date: string, monthStart: Date) => {
  const t = new Date(date + "T00:00:00Z").getTime();
  const end = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 1)).getTime();
  return t >= monthStart.getTime() && t < end;
};

export function monthStartUTC(d: Date) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}

export interface PeriodTotals {
  sales: number;
  orderProfit: number;
  expenses: number;
  netProfit: number;
  ordersDelivered: number;
}

export function periodTotals(d: FinanceData, from: Date, to: Date): PeriodTotals {
  const oc = orderCalcs(d);
  const within = (date: string) => {
    const t = new Date(date + "T00:00:00Z").getTime();
    return t >= from.getTime() && t < to.getTime();
  };
  const rows = oc.filter((r) => within(r.order.order_date));
  const delivered = rows.filter((r) => r.order.status === "Delivered");
  const sales = delivered.reduce((s, r) => s + r.calc.totalSale, 0);
  const orderProfit = rows.reduce((s, r) => s + r.calc.profit, 0);
  const expenses = d.expenses.filter((e) => within(e.expense_date)).reduce((s, e) => s + n(e.amount), 0);
  return { sales, orderProfit, expenses, netProfit: orderProfit - expenses, ordersDelivered: delivered.length };
}

export function monthlyTable(d: FinanceData, start: Date, months = 12) {
  return Array.from({ length: months }, (_, i) => {
    const from = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1));
    const to = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i + 1, 1));
    return { month: from, ...periodTotals(d, from, to) };
  });
}

export function summary(d: FinanceData, today = new Date()) {
  const oc = orderCalcs(d);
  const s = d.settings;
  const wallets = walletCalcs(d);
  const totalCash = wallets.reduce((a, w) => a + w.balance, 0);
  const dues = dueRows(d.dues, s);
  const receivableDues = dues.filter((r) => r.due_type === "Receivable").reduce((a, r) => a + r.balance, 0);
  const pendingOrders = oc.reduce((a, r) => a + r.calc.pending, 0);
  const receivable = receivableDues + pendingOrders;
  const payable = dues.filter((r) => r.due_type === "Payable").reduce((a, r) => a + r.balance, 0);
  const soldCost = oc.filter((r) => r.order.status === "Delivered").reduce((a, r) => a + r.calc.productCost, 0);
  const inventoryValue = n(s?.inventory_opening) + d.inventory.reduce((a, r) => a + n(r.amount), 0) - soldCost;
  const accessoriesValue =
    n(s?.accessories_opening) + d.accessories.reduce((a, r) => a + n(r.qty) * n(r.rate), 0) - d.orders.reduce((a, o) => a + n(o.packaging_cost), 0);
  const assetsValue = n(s?.assets_opening) + d.assets.reduce((a, r) => a + n(r.qty) * n(r.rate), 0);
  // Manual valuation items count once they are active and effective; void items never count.
  const todayStr = today.toISOString().slice(0, 10);
  const manualItems = (d.valuationItems ?? []).filter((i) => i.status === "active" && i.effective_date <= todayStr);
  const manualAssets = manualItems.filter((i) => i.kind === "asset").reduce((a, i) => a + n(i.amount), 0);
  const manualLiabilities = manualItems.filter((i) => i.kind === "liability").reduce((a, i) => a + n(i.amount), 0);
  const businessValue =
    totalCash + inventoryValue + accessoriesValue + assetsValue + receivable - payable + manualAssets - manualLiabilities;
  const delivered = oc.filter((r) => r.order.status === "Delivered");
  const salesAll = delivered.reduce((a, r) => a + r.calc.totalSale, 0);
  const orderProfitAll = oc.reduce((a, r) => a + r.calc.profit, 0);
  const expensesAll = d.expenses.reduce((a, e) => a + n(e.amount), 0);
  const netSinceStart = orderProfitAll - expensesAll;
  const ms = monthStartUTC(today);
  const next = new Date(Date.UTC(ms.getUTCFullYear(), ms.getUTCMonth() + 1, 1));
  const thisMonth = periodTotals(d, ms, next);
  const ps = productStats(d);
  return {
    wallets,
    totalCash,
    receivable,
    receivableDues,
    pendingOrders,
    payable,
    inventoryValue,
    accessoriesValue,
    assetsValue,
    manualItems,
    manualAssets,
    manualLiabilities,
    businessValue,
    salesAll,
    orderProfitAll,
    expensesAll,
    netSinceStart,
    allTimeNet: netSinceStart + n(s?.prior_net_profit),
    thisMonth,
    counts: {
      pending: d.orders.filter((o) => o.status === "Pending").length,
      delivered: delivered.length,
      returnedCancelled: d.orders.filter((o) => o.status === "Returned" || o.status === "Cancelled").length,
      breakEvenReached: ps.filter((p) => p.status === "REACHED").length,
      breakEvenNotYet: ps.filter((p) => p.status === "Not yet").length,
    },
  };
}

export function shareholderStats(d: FinanceData, businessValue: number) {
  return d.shareholders.map((sh) => {
    const addedLater = d.capital.filter((c) => c.shareholder === sh.name && c.entry_type === "Investment").reduce((a, c) => a + n(c.amount), 0);
    const withdrawn = d.capital.filter((c) => c.shareholder === sh.name && c.entry_type === "Withdrawal").reduce((a, c) => a + n(c.amount), 0);
    const totalIn = n(sh.initial_investment) + addedLater;
    const value = (businessValue * n(sh.share_pct)) / 100;
    return { shareholder: sh, addedLater, totalIn, value, withdrawn, gain: value + withdrawn - totalIn };
  });
}

export function newInvestorPrice(businessValue: number, holders: number, premiumPct: number) {
  if (holders <= 0) return 0;
  return (businessValue * (1 + premiumPct / 100)) / holders;
}

export function customerLookup(d: Pick<FinanceData, "products" | "inventory" | "orders">, name: string) {
  const key = name.trim().toLowerCase();
  const rows = orderCalcs(d).filter((r) => (r.order.customer_name ?? "").trim().toLowerCase() === key);
  const delivered = rows.filter((r) => r.order.status === "Delivered");
  const billed = delivered.reduce((a, r) => a + r.calc.totalSale, 0);
  const cost = rows.reduce((a, r) => a + r.calc.totalCost, 0);
  const profit = rows.reduce((a, r) => a + r.calc.profit, 0);
  return { deliveredOrders: delivered.length, billed, cost, profit, profitPct: billed ? profit / billed : 0 };
}

export { inMonth };

export const fmt = (v: number) =>
  "৳" + Math.round(v).toLocaleString("en-US");
