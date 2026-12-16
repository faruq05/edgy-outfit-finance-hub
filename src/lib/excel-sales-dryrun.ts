import { read, utils } from "xlsx";

/**
 * Dry run for multi-product sales orders and their payments. It only reads the workbook and reports
 * what would be written. Nothing here touches the database; the live write needs approval first.
 *
 * Sheet "SalesOrders": one row per product line. Order-level columns (customer, channel, discount,
 * delivery, costs, status, cost wallet) are read from the first row of each Order No; later rows for
 * the same order only need Order No, Product, Qty and Selling Price.
 * Sheet "OrderPayments": one row per payment. Payments are recorded in the order they appear.
 */
export const SALES_SHEETS = {
  orders: "SalesOrders",
  payments: "OrderPayments",
} as const;

export const SALES_STATUSES = [
  "Pending",
  "Confirmed",
  "Processing",
  "Shipped",
  "Delivered",
  "Returned",
  "Cancelled",
] as const;
export const SALES_CHANNELS = [
  "Facebook",
  "Instagram",
  "Website",
  "WhatsApp",
  "Direct Person",
] as const;

export interface SalesDryRunLine {
  order_no: string;
  product_name: string;
  qty: number;
  unit_price: number;
}
export interface SalesDryRunOrder {
  order_no: string;
  order_date: string;
  channel: string;
  customer_name: string | null;
  phone: string | null;
  status: string;
  discount: number;
  delivery_charge: number;
  courier_cost: number;
  design_cost: number;
  packaging_cost: number;
  boosting_cost: number;
  other_cost: number;
  cost_wallet: string | null;
  lines: SalesDryRunLine[];
}
export interface SalesDryRunPayment {
  order_no: string;
  paid_on: string;
  amount: number;
  account_code: string;
  note: string | null;
}
export interface SalesDryRunReport {
  orders: SalesDryRunOrder[];
  payments: SalesDryRunPayment[];
  issues: { sheet: string; row: number; message: string }[];
}

const WALLET_CODES: Record<string, string> = {
  "cash in hand": "1000",
  bank: "1010",
  bkash: "1020",
  nagad: "1030",
  rocket: "1040",
  courier: "1050",
};

const txt = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const num = (v: unknown) => {
  const n = typeof v === "number" ? v : Number(txt(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
};
function isoDate(v: unknown): string | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const s = txt(v);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

export function dryRunSales(input: ArrayBuffer | Uint8Array): SalesDryRunReport {
  const wb = read(input, { type: "array", cellDates: true });
  const report: SalesDryRunReport = { orders: [], payments: [], issues: [] };
  const byNo = new Map<string, SalesDryRunOrder>();

  const orderSheet = wb.Sheets[SALES_SHEETS.orders];
  if (orderSheet) {
    const rows = utils.sheet_to_json<Record<string, unknown>>(orderSheet, {
      defval: null,
      raw: true,
    });
    rows.forEach((r, i) => {
      const rowNo = i + 2;
      const orderNo = txt(r["Order No"]);
      if (!orderNo) return;
      const product = txt(r["Product"]);
      if (!product) {
        report.issues.push({
          sheet: SALES_SHEETS.orders,
          row: rowNo,
          message: "Product is required on every product line.",
        });
        return;
      }
      let order = byNo.get(orderNo);
      if (!order) {
        const date = isoDate(r["Date"]);
        const status = txt(r["Order Status"]) || "Pending";
        const channel = txt(r["Channel"]) || "Not set";
        if (!date) {
          report.issues.push({
            sheet: SALES_SHEETS.orders,
            row: rowNo,
            message: `Order ${orderNo}: a valid Date is required.`,
          });
          return;
        }
        if (!(SALES_STATUSES as readonly string[]).includes(status)) {
          report.issues.push({
            sheet: SALES_SHEETS.orders,
            row: rowNo,
            message: `Order ${orderNo}: unknown status ${status}.`,
          });
          return;
        }
        if (channel !== "Not set" && !(SALES_CHANNELS as readonly string[]).includes(channel)) {
          report.issues.push({
            sheet: SALES_SHEETS.orders,
            row: rowNo,
            message: `Order ${orderNo}: channel "${channel}" is not one of the listed channels; it will be saved as typed.`,
          });
        }
        order = {
          order_no: orderNo,
          order_date: date,
          channel,
          customer_name: txt(r["Customer Name"]) || null,
          phone: txt(r["Phone"]) || null,
          status,
          discount: num(r["Discount (order)"]),
          delivery_charge: num(r["Delivery Charge (from customer)"]),
          courier_cost: num(r["Courier / Delivery Cost"]),
          design_cost: num(r["Design Cost"]),
          packaging_cost: num(r["Packaging Cost"]),
          boosting_cost: num(r["Boosting Cost"]),
          other_cost: num(r["Other Cost"]),
          cost_wallet: txt(r["Cost wallet"]) || null,
          lines: [],
        };
        byNo.set(orderNo, order);
        report.orders.push(order);
      }
      const qty = num(r["Qty"]);
      if (qty <= 0) {
        report.issues.push({
          sheet: SALES_SHEETS.orders,
          row: rowNo,
          message: `Order ${orderNo}: Qty must be more than zero.`,
        });
        return;
      }
      order.lines.push({
        order_no: orderNo,
        product_name: product,
        qty,
        unit_price: num(r["Selling Price (per piece)"]),
      });
    });
  } else {
    report.issues.push({
      sheet: SALES_SHEETS.orders,
      row: 1,
      message: "No SalesOrders sheet; no multi-product orders will be imported.",
    });
  }

  const paySheet = wb.Sheets[SALES_SHEETS.payments];
  if (paySheet) {
    const rows = utils.sheet_to_json<Record<string, unknown>>(paySheet, {
      defval: null,
      raw: true,
    });
    rows.forEach((r, i) => {
      const rowNo = i + 2;
      const orderNo = txt(r["Order No"]);
      if (!orderNo) return;
      const paidOn = isoDate(r["Date"]);
      const amount = num(r["Amount"]);
      const wallet = txt(r["Received In (wallet)"]).toLowerCase();
      const code = WALLET_CODES[wallet];
      if (!byNo.has(orderNo)) {
        report.issues.push({
          sheet: SALES_SHEETS.payments,
          row: rowNo,
          message: `Order ${orderNo} is not in SalesOrders.`,
        });
        return;
      }
      if (!paidOn || amount <= 0 || !code) {
        report.issues.push({
          sheet: SALES_SHEETS.payments,
          row: rowNo,
          message: `Order ${orderNo}: a Date, an Amount above zero and a known wallet are required.`,
        });
        return;
      }
      report.payments.push({
        order_no: orderNo,
        paid_on: paidOn,
        amount,
        account_code: code,
        note: txt(r["Note"]) || null,
      });
    });
  }

  for (const o of report.orders) {
    const total =
      o.lines.reduce((s, l) => s + l.qty * l.unit_price, 0) - o.discount + o.delivery_charge;
    const paid = report.payments
      .filter((p) => p.order_no === o.order_no)
      .reduce((s, p) => s + p.amount, 0);
    if (paid > total + 0.005) {
      report.issues.push({
        sheet: SALES_SHEETS.payments,
        row: 0,
        message: `Order ${o.order_no}: payments (${paid}) are more than the customer total (${total}); the excess becomes advance.`,
      });
    }
  }
  return report;
}
