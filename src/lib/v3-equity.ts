// Display helpers for shareholders. The database does the calculations and keeps full precision; screens show 2 decimals.
export const pct = (v: unknown) => `${Number(v ?? 0).toFixed(2)}%`;
export const investmentType = (r: { entry_type: string }) =>
  r.entry_type === "opening" ? "Opening investment" : r.entry_type === "loan" ? "Shareholder loan" : "New equity investment";
export const investorType = (r: { investor_type?: string | null }) => (r.investor_type === "new" ? "New investor" : "Existing shareholder");
