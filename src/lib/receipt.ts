// Customer receipt for one order, as a small PDF. Amounts are in Bangladeshi taka.
import type { Order } from "./finance";

const n = (v: number | null | undefined) => Number(v ?? 0) || 0;
const taka = (v: number) => `BDT ${Math.round(v * 100) / 100}`;

export interface ReceiptLines {
  title: string;
  lines: { label: string; value: string }[];
  total: number;
  paid: boolean;
}

export function receiptLines(o: Order): ReceiptLines {
  const sale = n(o.qty) * n(o.unit_price);
  const delivery = n(o.delivery_charge);
  const paid = o.payment_received;
  return {
    title: `Receipt ${o.order_no}`,
    lines: [
      { label: "Date", value: o.order_date },
      { label: "Customer", value: o.customer_name ?? "—" },
      { label: "Phone", value: o.phone ?? "—" },
      { label: "Address", value: o.address ?? "—" },
      { label: "Item", value: `${o.product_name} × ${n(o.qty)} @ ${taka(n(o.unit_price))}` },
      { label: "Items total", value: taka(sale) },
      { label: "Delivery charge", value: taka(delivery) },
      { label: "Order status", value: o.status },
      { label: "Payment", value: paid ? "Received" : "Due" },
    ],
    total: sale + delivery,
    paid,
  };
}

export async function downloadReceipt(o: Order) {
  const { jsPDF } = await import("jspdf");
  const r = receiptLines(o);
  const doc = new jsPDF({ unit: "mm", format: "a5" });
  doc.setFontSize(18);
  doc.text("Edgy Outfit", 14, 18);
  doc.setFontSize(11);
  doc.text(r.title, 14, 26);
  let y = 38;
  doc.setFontSize(10);
  for (const line of r.lines) {
    doc.text(line.label, 14, y);
    doc.text(doc.splitTextToSize(line.value, 80) as string[], 54, y);
    y += 8;
  }
  doc.setFontSize(12);
  doc.text(`Total: ${taka(r.total)}${r.paid ? " (paid)" : " (due)"}`, 14, y + 6);
  doc.setFontSize(9);
  doc.text("Thank you for shopping with Edgy Outfit.", 14, y + 18);
  doc.save(`receipt-${o.order_no.replace(/[^\w-]+/g, "_")}.pdf`);
}
