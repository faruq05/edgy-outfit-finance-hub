import { describe, expect, it } from "vitest";
import { customerDirectory } from "@/lib/customers";
import { LOW_STOCK_LIMIT, lowStockProducts, productLedger } from "@/lib/breakeven";
import { receiptLines } from "@/lib/receipt";
import { product, purchase, sale } from "./fixtures";

describe("customer directory", () => {
  it("groups orders by phone number, then by name", () => {
    const d = {
      products: [product("Tee")],
      inventory: [purchase("Tee", 10, 1000)],
      orders: [
        sale("Tee", 1, 500, { customer_name: "Rima", phone: "01711-000000", order_date: "2027-01-01" }),
        sale("Tee", 2, 500, { customer_name: "Rima Akter", phone: "017 11000000", order_date: "2027-02-01", address: "Dhaka" }),
        sale("Tee", 1, 500, { customer_name: "Sohel", phone: null, status: "Cancelled" }),
        sale("Tee", 1, 500, { customer_name: "sohel ", phone: null }),
        sale("Tee", 1, 500, { customer_name: null, phone: null }),
      ],
    };
    const rows = customerDirectory(d);
    expect(rows).toHaveLength(2);
    const rima = rows.find((r) => r.phone.startsWith("017"))!;
    expect(rima).toMatchObject({ name: "Rima Akter", orders: 2, delivered: 2, billed: 1500, lastOrder: "2027-02-01", address: "Dhaka" });
    expect(rows.find((r) => r.name.toLowerCase().startsWith("sohel"))).toMatchObject({ orders: 2, delivered: 1, returnedCancelled: 1, billed: 500 });
  });
});

describe("low stock", () => {
  it("lists products at or below the limit, lowest first, ignoring products without purchases", () => {
    const [a, b, c, d] = ["A", "B", "C", "D"].map((n) => product(n));
    const ledger = productLedger({
      products: [a!, b!, c!, d!],
      inventory: [purchase("A", 10, 100), purchase("B", 5, 100), purchase("C", 2, 100)],
      orders: [sale("A", 10 - LOW_STOCK_LIMIT - 1, 50), sale("B", 5, 50), sale("C", 1, 50)],
    });
    expect(lowStockProducts(ledger).map((l) => [l.product.name, l.remainingStock])).toEqual([["B", 0], ["C", 1]]);
  });
});

describe("receipt", () => {
  it("totals items and delivery and shows payment state", () => {
    const r = receiptLines(sale("Tee", 2, 500, { order_no: "EO-1", delivery_charge: 60, payment_received: false }));
    expect(r).toMatchObject({ title: "Receipt EO-1", total: 1060, paid: false });
    expect(r.lines.find((l) => l.label === "Payment")?.value).toBe("Due");
  });
});

import { buildDigest } from "@/lib/digest";
import { due } from "./fixtures";

describe("daily reminder digest", () => {
  const reminder = (id: string, remind_date: string, extra: Record<string, unknown> = {}) => ({ id, title: `R${id}`, remind_date, category: "General", recurrence: "none", done: false, note: null, ...extra });
  const empty = { products: [], inventory: [], orders: [], dues: [] };

  it("is null when nothing is due", () => {
    expect(buildDigest(empty, [reminder("1", "2027-06-01")], "2027-03-01", 7)).toBeNull();
  });

  it("lists upcoming and overdue reminders and dues, and skips settled and done ones", () => {
    const d = {
      ...empty,
      dues: [due({ person: "Karim", amount: 500, settled: 100, due_date: "2027-03-03" }), due({ person: "Paid", amount: 500, settled: 500, due_date: "2027-03-02" })],
    };
    const g = buildDigest(d, [reminder("1", "2027-03-02"), reminder("2", "2027-02-20"), reminder("3", "2027-03-02", { done: true })], "2027-03-01", 7)!;
    expect(g.items.map((i) => [i.title, i.overdue])).toEqual([["R2", true], ["R1", false], ["Karim", false]]);
    expect(g.subject).toBe("Edgy Outfit: 1 overdue, 2 coming up");
    expect(g.text).toContain("To receive ৳400");
  });

  it("expands a monthly reminder inside the window", () => {
    const g = buildDigest(empty, [reminder("m", "2027-01-05", { recurrence: "monthly" })], "2027-03-01", 7)!;
    expect(g.items.map((i) => i.date)).toEqual(["2027-03-05"]);
  });

  it("escapes html in titles", () => {
    const g = buildDigest(empty, [reminder("x", "2027-03-02", { title: "<b>hi</b>" })], "2027-03-01", 7)!;
    expect(g.html).toContain("&lt;b&gt;hi&lt;/b&gt;");
  });
});
