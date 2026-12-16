import { describe, expect, it } from "vitest";
import { utils, write } from "xlsx";
import { dryRunSales } from "@/lib/excel-sales-dryrun";

function book(sheets: Record<string, unknown[][]>) {
  const wb = utils.book_new();
  for (const [name, rows] of Object.entries(sheets))
    utils.book_append_sheet(wb, utils.aoa_to_sheet(rows), name);
  return new Uint8Array(write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
}

describe("sales dry run", () => {
  const header = [
    "Order No",
    "Date",
    "Channel",
    "Customer Name",
    "Phone",
    "Product",
    "Qty",
    "Selling Price (per piece)",
    "Order Status",
    "Delivery Charge (from customer)",
    "Courier / Delivery Cost",
    "Packaging Cost",
  ];
  it("groups product lines under one order and reads payments", () => {
    const report = dryRunSales(
      book({
        SalesOrders: [
          header,
          [
            "DM-9001",
            "2027-01-10",
            "Facebook",
            "DM Rahim",
            "01700000001",
            "DM Tee",
            2,
            450,
            "Delivered",
            80,
            60,
            6,
          ],
          ["DM-9001", null, null, null, null, "DM Cap", 1, 300, null, null, null, null],
        ],
        OrderPayments: [
          ["Order No", "Date", "Amount", "Received In (wallet)", "Note"],
          ["DM-9001", "2027-01-10", 500, "Cash in Hand", "advance"],
          ["DM-9001", "2027-01-14", 480, "bKash", "balance"],
          ["DM-9999", "2027-01-14", 10, "Cash in Hand", "unknown order"],
        ],
      }),
    );
    expect(report.orders).toHaveLength(1);
    expect(report.orders[0]?.lines).toHaveLength(2);
    expect(report.payments).toHaveLength(2);
    expect(report.payments[1]?.account_code).toBe("1020");
    expect(report.issues.some((i) => i.message.includes("not in SalesOrders"))).toBe(true);
  });

  it("flags an unknown status and a missing date without writing anything", () => {
    const report = dryRunSales(
      book({
        SalesOrders: [
          header,
          ["DM-9002", null, "Website", "X", "1", "DM Tee", 1, 450, "Shipped", 0, 0, 0],
        ],
      }),
    );
    expect(report.orders).toHaveLength(0);
    expect(report.issues.length).toBeGreaterThan(0);
  });
});
