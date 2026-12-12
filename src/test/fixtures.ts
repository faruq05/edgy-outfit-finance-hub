import type { Due, FinanceData, InventoryPurchase, Order, Product, Wallet } from "@/lib/finance";

const ts = "2027-01-01T00:00:00Z";
let seq = 0;
const id = (p: string) => `${p}-${++seq}`;

export const product = (name: string, extra: Partial<Product> = {}): Product => ({
  id: id("p"),
  created_at: ts,
  name,
  sku: null,
  category: null,
  image_path: null,
  usual_price: null,
  old_cost: null,
  earlier_investment: null,
  ...extra,
});

export const purchase = (
  product_name: string,
  pieces: number,
  amount: number,
  extra: Partial<InventoryPurchase> = {},
): InventoryPurchase => ({
  id: id("ip"),
  archived_at: null,
  product_id: null,
  created_at: ts,
  purchase_date: "2027-01-05",
  product_name,
  pieces,
  amount,
  paid_from: null,
  note: null,
  fingerprint: null,
  ...extra,
});

export const sale = (
  product_name: string,
  qty: number,
  unit_price: number,
  extra: Partial<Order> = {},
): Order => ({
  id: id("o"),
  archived_at: null,
  product_id: null,
  created_at: ts,
  updated_at: ts,
  order_date: "2027-01-10",
  order_no: id("EO"),
  customer_name: null,
  phone: null,
  address: null,
  product_name,
  qty,
  unit_price,
  delivery_charge: 0,
  status: "Delivered",
  payment_received: true,
  wallet: null,
  courier_cost: 0,
  design_cost: 0,
  packaging_cost: 0,
  boosting_cost: 0,
  other_cost: 0,
  ...extra,
});

export const due = (extra: Partial<Due>): Due => ({
  id: id("d"),
  created_at: ts,
  due_created: "2027-01-01",
  due_date: null,
  due_type: "Receivable",
  fingerprint: null,
  money_moved: false,
  person: "Someone",
  reason: null,
  settled: 0,
  amount: 0,
  wallet: null,
  ...extra,
});

export const wallet = (name: string, extra: Partial<Wallet> = {}): Wallet => ({
  id: id("w"),
  created_at: ts,
  name,
  sort: 0,
  starting_balance: 0,
  correction: 0,
  ...extra,
});

export const emptyFinance = (extra: Partial<FinanceData> = {}): FinanceData => ({
  orders: [],
  products: [],
  inventory: [],
  accessories: [],
  assets: [],
  expenses: [],
  dues: [],
  shareholders: [],
  capital: [],
  wallets: [],
  settings: null,
  ...extra,
});
