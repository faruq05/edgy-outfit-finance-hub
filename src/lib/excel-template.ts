import { utils, write } from "xlsx";

/** Sheet names and column headers the importer reads. Keep these in step with excel-import.ts. */
export const TEMPLATE_SHEETS: {
  name: string;
  headers: string[];
  example: (string | number | null)[][];
}[] = [
  {
    name: "Products",
    headers: [
      "Product Name (use this exact name everywhere)",
      "Product Code / SKU",
      "Usual Selling Price",
      "Cost per piece - OLD stock (only if not bought in this sheet)",
      "Earlier investment on this product (optional)",
    ],
    example: [["Example Tee", "EX-TEE-001", 450, 0, 0]],
  },
  {
    name: "Inventory",
    headers: ["Date", "Product", "Pieces bought", "Total amount paid", "Paid From", "Note"],
    example: [["2027-01-03", "Example Tee", 100, 25000, "Cash in Hand", "Example purchase"]],
  },
  {
    name: "Accessories",
    headers: ["Date", "Item (packet, tape, poly, tag...)", "Qty", "Rate", "Paid From", "Note"],
    example: [["2027-01-04", "Example poly bag", 500, 3, "Cash in Hand", "Example supplies"]],
  },
  {
    name: "Assets",
    headers: [
      "Date",
      "Asset (heat press, light ring, website...)",
      "Qty",
      "Rate",
      "Paid From",
      "Note",
    ],
    example: [["2027-01-02", "Example sewing machine", 1, 45000, "Nagad", "Example asset"]],
  },
  {
    name: "Customers",
    headers: [
      "Date",
      "Order No",
      "Customer Name",
      "Phone",
      "Address",
      "Product",
      "Qty",
      "Selling Price (per piece)",
      "Delivery Charge (from customer)",
      "Order Status (Delivered = counted)",
      "Payment Received?",
      "Received In (wallet)",
      "Courier / Delivery Cost",
      "Design Cost",
      "Packaging Cost",
      "Boosting Cost",
      "Other Cost",
    ],
    example: [
      [
        "2027-01-10",
        "EX-1001",
        "Example Customer",
        "01700000000",
        "Dhaka",
        "Example Tee",
        2,
        450,
        80,
        "Delivered",
        "Yes",
        "Cash in Hand",
        60,
        0,
        6,
        0,
        0,
      ],
    ],
  },
  {
    name: "Expenses",
    headers: ["Date", "Category", "Description", "Amount", "Paid From"],
    example: [["2027-01-05", "Rent", "Example shop rent", 15000, "Cash in Hand"]],
  },
  {
    name: "Dues",
    headers: [
      "Date",
      "Person",
      "Type (Receivable = I will get / Payable = I must pay)",
      "Reason",
      "Amount",
      "Money moved at start? (loan = Yes)",
      "Wallet",
      "Settled so far (type running total)",
    ],
    example: [
      [
        "2027-01-15",
        "Example person",
        "Receivable",
        "Example balance",
        1000,
        "No",
        "Cash in Hand",
        0,
      ],
    ],
  },
  {
    name: "Shareholders",
    headers: ["Shareholder Name", "Money put in at start", "Share %"],
    example: [["Example shareholder", 50000, 25]],
  },
  {
    name: "CapitalLog",
    headers: ["Date", "Shareholder", "Type (Investment / Withdrawal)", "Amount", "Wallet", "Note"],
    example: [
      ["2027-01-02", "Example shareholder", "Investment", 10000, "Cash in Hand", "Example capital"],
    ],
  },
  {
    name: "Settings",
    headers: ["Wallet", "Opening balance", "", "", "Expense category"],
    example: [["Cash in Hand", 0, null, null, "Rent"]],
  },
];

const README = [
  ["Edgy Outfit import template"],
  [""],
  ["How to use"],
  ["1. Fill the sheets below. Keep the header row exactly as it is."],
  ["2. Dates as yyyy-mm-dd or a date cell. Amounts as plain numbers."],
  ["3. Leave the example row out or replace it. Rows with a blank key column are skipped."],
  ["4. Upload the file on the Excel Import page and check the preview before importing."],
  ["Sheets not in the file are skipped, so you can import one section at a time."],
];

/** Blank template with a read-me sheet and one example row per section. */
export function buildImportTemplate(): Uint8Array<ArrayBuffer> {
  const wb = utils.book_new();
  utils.book_append_sheet(wb, utils.aoa_to_sheet(README), "READ ME");
  for (const s of TEMPLATE_SHEETS) {
    utils.book_append_sheet(wb, utils.aoa_to_sheet([s.headers, ...s.example]), s.name);
  }
  const out = write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return new Uint8Array(out);
}
