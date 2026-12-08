import { describe, expect, it } from "vitest";
import { utils, write } from "xlsx";
import { parseWorkbook } from "@/lib/excel-import";

function workbook(customers: unknown[][]) {
  const book = utils.book_new();
  const settings = utils.aoa_to_sheet([
    ["Wallets / Accounts", null, "Order Status", "Yes/No", "Expense Categories", null, null, null, "Setting", "Value"],
    ["Cash in Hand", null, "Delivered", "Yes", "Transport", null, null, null, "Sheet start month", new Date("2027-01-01T00:00:00Z")],
  ]);
  const opening = utils.aoa_to_sheet(Array.from({ length: 12 }, (_, i) => [i === 0 ? "Starting figures" : null, i === 6 ? 500 : null]));
  utils.book_append_sheet(book, settings, "Settings");
  utils.book_append_sheet(book, opening, "Opening");
  utils.book_append_sheet(book, utils.aoa_to_sheet([["Product Name (use this exact name everywhere)", "Product Code / SKU", "Usual Selling Price"], ["Tee", "T-1", 800]]), "Products");
  utils.book_append_sheet(book, utils.aoa_to_sheet([["Date", "Order No", "Product", "Qty", "Selling Price (per piece)", "Order Status (Delivered = counted)", "Payment Received?"], ...customers]), "Customers");
  utils.book_append_sheet(book, utils.aoa_to_sheet([
    ["Shareholder Name", "Money put in at start", "Added later (CapitalLog)", "Total put in", "Share %"],
    ["Shareholder 1", 21500, null, null, 0.25],
    ["Shareholder 2", 21500, null, null, 0.25],
    [null, null, null, null, null],
    ["TOTAL", 43000, null, null, 0.5],
    ["Names are placeholders - type the real names."],
    ["NEW INVESTOR CALCULATOR"],
    ["Current business value", 100000],
  ]), "Shareholders");
  return write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
}

describe("Excel workbook import", () => {
  it("maps workbook columns and opening values", () => {
    const result = parseWorkbook(workbook([[new Date("2027-01-05T00:00:00Z"), "EO-1", "Tee", 2, 800, "Delivered", "Yes"]]));
    expect(result.orders[0]).toMatchObject({ order_no: "EO-1", product_name: "Tee", qty: 2, unit_price: 800, status: "Delivered", payment_received: true });
    expect(result.settings[0]).toMatchObject({ start_month: "2027-01-01", inventory_opening: 500 });
    expect(result.wallets[0]).toMatchObject({ name: "Cash in Hand" });
  });

  it("keeps the first duplicate order instead of importing it twice", () => {
    const result = parseWorkbook(workbook([
      [new Date("2027-01-05T00:00:00Z"), "EO-1", "Tee", 1, 800, "Pending", "No"],
      [new Date("2027-01-06T00:00:00Z"), "EO-1", "Tee", 3, 900, "Delivered", "Yes"],
    ]));
    expect(result.orders).toHaveLength(1);
    expect(result.orders[0]?.["qty"]).toBe(1);
    expect(result.skipped).toBe(1);
    expect(result.issues[0]).toMatchObject({ sheet: "Customers", row: 3 });
  });

  it("rejects missing required fields and unsupported statuses", () => {
    const result = parseWorkbook(workbook([
      [null, "EO-2", "Tee", 1, 800, "Pending", "No"],
      [new Date("2027-01-05T00:00:00Z"), "EO-3", "Tee", 1, 800, "Shipped", "No"],
    ]));
    expect(result.orders).toHaveLength(0);
    expect(result.skipped).toBe(2);
    expect(result.issues.map((i) => i.row)).toEqual([2, 3]);
  });

  it("imports only the shareholders listed above the TOTAL row", () => {
    const result = parseWorkbook(workbook([]));
    expect(result.shareholders.map((row) => row["name"])).toEqual(["Shareholder 1", "Shareholder 2"]);
    expect(result.shareholders[0]).toMatchObject({ initial_investment: 21500, share_pct: 25 });
  });
});
