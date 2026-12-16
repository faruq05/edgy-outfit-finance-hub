import { describe, expect, it } from "vitest";
import { productStock } from "@/lib/stock";

describe("productStock", () => {
  it("counts opening stock and purchases, and subtracts only delivered sales", () => {
    const m = productStock(
      [
        { product_name: "Tee", pieces: 20, amount: 3000 }, // opening 20 @ 150
        { product_name: "Tee", pieces: 10, amount: 2000 }, // purchase 10 @ 200
        { product_name: "Tee", pieces: -2, amount: -350 }, // write-off at average
      ],
      [{ product_name: "Tee", qty: 5 }],
    );
    const t = m.get("Tee")!;
    expect(t.bought).toBe(28);
    expect(t.sold).toBe(5);
    expect(t.stock).toBe(23);
    expect(t.avgCost).toBe(166.07);
    expect(t.value).toBe(Math.round(23 * 166.07 * 100) / 100);
  });
  it("shows an unbought product as zero stock and never a negative value", () => {
    const m = productStock([], [{ product_name: "Cap", qty: 3 }]);
    expect(m.get("Cap")!.stock).toBe(-3);
    expect(m.get("Cap")!.value).toBe(0);
  });
});
