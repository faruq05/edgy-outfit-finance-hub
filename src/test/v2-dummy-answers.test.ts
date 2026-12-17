// Runs the V2 ledger SQL in an in-memory Postgres (PGlite), imports the dummy workbook the same way
// the app does (import_workbook), and checks the numbers against the Answers sheet of
// edgy-outfit-v2-dummy-data.xlsx. The SQL files are the ones in deploy/, in the order they must be run.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

const DEPLOY = join(__dirname, "..", "..", "deploy");
const ORDER = [
  "new-supabase-setup.sql",
  "v2-ledger-setup.sql",
  "v2-assets-setup.sql",
  "v2-dtf-setup.sql",
  "v2-formulas-setup.sql",
  "v2-expense-ledger-setup.sql",
  "v2-dues-ledger-setup.sql",
  "v2-purchases-ledger-setup.sql",
  "v2-orders-ledger-setup.sql",
  "v2-orders-upgrade-setup.sql",
  "v2-reports-setup.sql",
  "v2-commission-shareholders-setup.sql",
  "v2-import-setup.sql",
  "v2-refunds-setup.sql",
  "v2-capital-ledger-setup.sql",
  "v2-erp-updates-setup.sql", // replaces several functions above, so it must be last
];
const UID = "11111111-1111-1111-1111-111111111111";

// Rows as the Excel import sends them (dates as ISO strings).
const rows = <T extends Record<string, unknown>>(list: T[]) =>
  list.map((r, i) => ({ id: randomUUID(), created_at: "2027-01-01T00:00:00Z", fingerprint: `row${i}`, ...r }));

const payload = {
  products: rows([
    { name: "DM Classic Tee", sku: "DM-TEE-001", usual_price: 450, old_cost: 0, earlier_investment: 0 },
    { name: "DM Polo Tee", sku: "DM-POLO-001", usual_price: 550, old_cost: 0, earlier_investment: 0 },
    { name: "DM Hoodie", sku: "DM-HOOD-001", usual_price: 1200, old_cost: 0, earlier_investment: 0 },
    { name: "DM Cap", sku: "DM-CAP-001", usual_price: 300, old_cost: 0, earlier_investment: 0 },
  ]),
  inventory: rows([
    { purchase_date: "2027-01-03", product_name: "DM Classic Tee", pieces: 100, amount: 25000, paid_from: "Cash in Hand", note: "DM purchase, paid" },
    { purchase_date: "2027-01-05", product_name: "DM Polo Tee", pieces: 80, amount: 32000, paid_from: "bKash", note: "DM purchase, paid" },
    { purchase_date: "2027-01-10", product_name: "DM Hoodie", pieces: 40, amount: 36000, paid_from: null, note: "DM purchase, on credit" },
    { purchase_date: "2027-01-12", product_name: "DM Cap", pieces: 60, amount: 6000, paid_from: "Cash in Hand", note: "DM purchase, paid" },
  ]),
  accessories: rows([
    { purchase_date: "2027-01-04", item: "DM poly bag", qty: 500, rate: 3, paid_from: "Cash in Hand", note: "DM supplies" },
    { purchase_date: "2027-01-06", item: "DM sticker", qty: 300, rate: 2, paid_from: "bKash", note: "DM supplies" },
  ]),
  assets: rows([{ purchase_date: "2027-01-02", item: "DM sewing machine", qty: 1, rate: 45000, paid_from: "Nagad", note: "DM asset" }]),
  expenses: rows([
    { expense_date: "2027-01-05", category: "Rent", description: "DM shop rent", amount: 15000, paid_from: "Cash in Hand" },
    { expense_date: "2027-01-09", category: "Boosting/Ads (not per order)", description: "DM Facebook ads", amount: 4000, paid_from: "bKash" },
    { expense_date: "2027-01-17", category: "Transport", description: "DM courier pickup", amount: 800, paid_from: "Nagad" },
    { expense_date: "2027-01-25", category: "Utilities", description: "DM electricity (unpaid)", amount: 2500, paid_from: null },
  ]),
  dues: rows([
    { due_created: "2027-01-15", person: "DM Nasima refund", due_type: "Receivable", reason: "DM refund owed for a faulty batch", amount: 1000, money_moved: false, wallet: "Cash in Hand", settled: 400, due_date: null },
    { due_created: "2027-01-20", person: "DM Lender", due_type: "Payable", reason: "DM loan received", amount: 20000, money_moved: true, wallet: "Cash in Hand", settled: 5000, due_date: null },
  ]),
  capital: rows([
    { entry_date: "2027-01-02", shareholder: "DM Investor", entry_type: "Investment", amount: 50000, wallet: "Cash in Hand", note: "DM capital" },
    { entry_date: "2027-01-02", shareholder: "DM Investor", entry_type: "Investment", amount: 40000, wallet: "bKash", note: "DM capital" },
    { entry_date: "2027-01-02", shareholder: "DM Investor", entry_type: "Investment", amount: 60000, wallet: "Nagad", note: "DM capital" },
  ]),
  orders: rows([
    { order_no: "DM-1001", order_date: "2027-01-10", customer_name: "DM Rahim", phone: "01700000001", address: "Dhaka", product_name: "DM Classic Tee", qty: 2, unit_price: 450, delivery_charge: 80, status: "Delivered", payment_received: true, wallet: "Cash in Hand", courier_cost: 60, design_cost: 0, packaging_cost: 6, boosting_cost: 0, other_cost: 0 },
    { order_no: "DM-1002", order_date: "2027-01-12", customer_name: "DM Karim", phone: "01700000002", address: "Chattogram", product_name: "DM Hoodie", qty: 1, unit_price: 1200, delivery_charge: 120, status: "Delivered", payment_received: true, wallet: "bKash", courier_cost: 100, design_cost: 0, packaging_cost: 10, boosting_cost: 50, other_cost: 0 },
    { order_no: "DM-1003", order_date: "2027-01-14", customer_name: "DM Nasima", phone: "01700000003", address: "Sylhet", product_name: "DM Cap", qty: 3, unit_price: 300, delivery_charge: 60, status: "Delivered", payment_received: false, wallet: null, courier_cost: 60, design_cost: 0, packaging_cost: 5, boosting_cost: 0, other_cost: 0 },
    { order_no: "DM-1004", order_date: "2027-01-15", customer_name: "DM Sabbir", phone: "01700000004", address: "Dhaka", product_name: "DM Polo Tee", qty: 1, unit_price: 550, delivery_charge: 0, status: "Pending", payment_received: false, wallet: null },
    { order_no: "DM-1005", order_date: "2027-01-16", customer_name: "DM Jamal", phone: "01700000005", address: "Dhaka", product_name: "DM Polo Tee", qty: 1, unit_price: 550, delivery_charge: 0, status: "Returned", payment_received: false, wallet: null },
    { order_no: "DM-1006", order_date: "2027-01-20", customer_name: "DM Tania", phone: "01700000006", address: "Rajshahi", product_name: "DM Cap", qty: 2, unit_price: 300, delivery_charge: 60, status: "Cancelled", payment_received: false, wallet: null },
  ]),
};

let db: PGlite;

async function balances(): Promise<Record<string, number>> {
  const r = await db.query<{ code: string; net_debit: string }>("select code, net_debit from ledger_account_balances");
  return Object.fromEntries(r.rows.map((x) => [x.code, Number(x.net_debit)]));
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create schema if not exists auth;
    create or replace function auth.uid() returns uuid language sql stable as $$ select '${UID}'::uuid $$;
    create or replace function auth.role() returns text language sql stable as $$ select null::text $$;
    create or replace function auth.jwt() returns jsonb language sql stable as $$ select null::jsonb $$;
    create or replace function auth.email() returns text language sql stable as $$ select null::text $$;
    do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
    do $$ begin create role anon; exception when duplicate_object then null; end $$;
    do $$ begin create role service_role; exception when duplicate_object then null; end $$;
    create schema if not exists extensions;
    create schema if not exists cron;
    create schema if not exists storage;
    create table if not exists storage.buckets (id text primary key, name text, public boolean default false);
    create table if not exists storage.objects (id uuid default gen_random_uuid() primary key, bucket_id text, name text, owner uuid, metadata jsonb);
  `);
  for (const f of ORDER) {
    // pg_cron is not available here; its scheduling lines are skipped (they do not affect the ledger).
    const sql = readFileSync(join(DEPLOY, f), "utf8")
      .replace(/create extension if not exists pg_cron;/g, "")
      .replace(/^.*cron\.[^\n]*$/gm, "-- cron removed");
    await db.exec(sql);
  }
  await db.exec(`insert into public.user_roles (user_id, role) values ('${UID}', 'admin')`);
  await db.query("select public.import_workbook($1::jsonb, 'dummy.xlsx')", [JSON.stringify(payload)]);
}, 120_000);

afterAll(async () => {
  await db?.close();
});

describe("V2 dummy workbook agrees with the Answers sheet", () => {
  it("wallets: Cash in Hand, bKash and Nagad", async () => {
    const b = await balances();
    expect(b["1000"]).toBe(18880);
    expect(b["1020"]).toBe(4720);
    expect(b["1030"]).toBe(14200);
  });

  it("product inventory is the remaining stock at weighted average cost", async () => {
    expect((await balances())["1200"]).toBe(97300);
  });

  it("sales, delivery income and COGS come only from Delivered orders", async () => {
    const b = await balances();
    expect(-b["4000"]).toBe(3000);
    expect(-b["4010"]).toBe(260);
    expect(b["5000"]).toBe(1700);
  });

  it("order costs (courier, boosting, packaging) are 291", async () => {
    // Direct Order Costs holds the 291 for all three Delivered orders.
    expect((await balances())["5110"]).toBe(291);
  });

  it("operating expenses are 22,300", async () => {
    expect((await balances())["5100"]).toBe(22300);
  });

  it("customer receivables: unpaid DM-1003 (960) plus refund owed (600)", async () => {
    expect((await balances())["1100"]).toBe(1560);
  });

  it("supplier payable is the credit purchase; loan payable is 15,000 open", async () => {
    const b = await balances();
    expect(-b["2000"]).toBe(36000);
    expect(-b["2100"]).toBe(15000);
  });

  it("fixed assets at cost and share capital", async () => {
    const b = await balances();
    expect(b["1300"]).toBe(45000);
    expect(-b["3000"]).toBe(150000);
  });

  it("supplies stock is 2,100 (poly bags 1,500 and stickers 600)", async () => {
    expect((await balances())["1220"]).toBe(2100);
  });

  it("the trial balance balances", async () => {
    const r = await db.query<{ is_balanced: boolean }>("select is_balanced from ledger_trial_balance");
    expect(r.rows[0].is_balanced).toBe(true);
  });

  // Known differences from the Answers sheet, left open for the owner to decide (see docs/V2-PROGRESS.md).
  it.todo("the refund owed to us (1,000) should not reduce profit: today it is posted to Sales Discount 4900");
  it.todo("unpaid order costs (291) with no cost wallet: Answers show only the 2,500 electricity as payable");
});
