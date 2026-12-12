import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const mutateAsync = vi.fn(async () => undefined);
vi.mock("@/lib/data", () => ({
  useSave: () => ({ mutateAsync, isPending: false }),
  useRemove: () => ({ mutateAsync: vi.fn(async () => undefined), isPending: false }),
}));
vi.mock("@tanstack/react-router", () => ({
  useRouterState: ({ select }: { select: (s: { location: { searchStr: string } }) => string }) =>
    select({ location: { searchStr: "" } }),
}));

import { CrudPage, type Field } from "@/components/app/CrudPage";

const fields: Field[] = [
  { key: "order_date", label: "Date", type: "date" },
  { key: "order_no", label: "Order no.", type: "text" },
  { key: "amount", label: "Amount (BDT)", type: "number" },
  { key: "status", label: "Status", type: "select", options: ["Delivered", "Pending"], bulk: true },
  { key: "paid", label: "Payment received", type: "bool", bulk: true },
];
const rows = [
  {
    id: "1",
    order_date: "2026-01-02",
    order_no: "A-1",
    amount: 100,
    status: "Delivered",
    paid: true,
  },
  {
    id: "2",
    order_date: "2026-01-03",
    order_no: "A-2",
    amount: 250,
    status: "Pending",
    paid: false,
  },
];
const page = () =>
  render(
    <CrudPage
      title="Orders"
      table="orders"
      rows={rows}
      fields={fields}
      filterKey="status"
      dateKey="order_date"
      totals={[{ key: "amount", money: true }]}
    />,
  );

describe("CrudPage", () => {
  it("shows filter chips with counts and totals for the shown records", () => {
    page();
    expect(screen.getByRole("button", { name: /Pending 1/ })).toBeInTheDocument();
    expect(screen.getByText("৳350")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Pending 1/ }));
    expect(screen.getAllByText("৳250")).toHaveLength(2); // the row and the totals bar
    expect(screen.queryByText("A-1")).not.toBeInTheDocument();
  });

  it("opens a detail panel when a row is clicked", () => {
    page();
    fireEvent.click(screen.getByText("A-2"));
    const panel = screen.getByRole("dialog");
    expect(within(panel).getByText("A-2")).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: /Edit/ })).toBeInTheDocument();
  });

  it("flips a yes/no pill with one click", () => {
    page();
    fireEvent.click(screen.getAllByTitle(/set Payment received to Yes/)[0]!);
    expect(mutateAsync).toHaveBeenCalledWith({ id: "2", values: { paid: true } });
  });

  it("switches to cards", () => {
    page();
    fireEvent.click(screen.getByTitle("Card view"));
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 3 }).length).toBe(2);
  });
});
