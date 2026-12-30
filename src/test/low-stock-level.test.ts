import { describe, expect, it } from "vitest";
import { lowStockProducts, type ProductLedger } from "@/lib/breakeven";

const l = (name: string, left: number, extra: Record<string, unknown> = {}) =>
  ({
    product: { id: name, name, ...extra },
    purchaseQty: 10,
    remainingStock: left,
  }) as unknown as ProductLedger;

describe("low stock levels", () => {
  it("uses the default unless the product has its own level", () => {
    const out = lowStockProducts(
      [l("A", 4), l("B", 4, { low_stock_level: 2 }), l("C", 8, { low_stock_level: 10 })],
      5,
    );
    expect(out.map((x) => x.product.name)).toEqual(["A", "C"]);
  });
  it("never flags an inactive product", () => {
    expect(lowStockProducts([l("A", 0, { is_active: false })], 5)).toEqual([]);
  });
});
