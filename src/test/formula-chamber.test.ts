import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { FORMULA_DEFAULTS, commissionableProfit, commissionableSales, effectiveSettings, previewFormula } from "@/lib/v2/formula-registry";
import { assetMonthlyCharge } from "@/lib/v2/formulas";

describe("Formula Chamber defaults", () => {
  it("match the seed in deploy/v2-formulas-setup.sql", () => {
    const sql = readFileSync(resolve(process.cwd(), "deploy/v2-formulas-setup.sql"), "utf8");
    for (const f of FORMULA_DEFAULTS) {
      expect(sql).toContain(`'${f.key}'`);
      for (const [k, v] of Object.entries(f.defaults)) {
        expect(sql).toContain(`"${k}": ${typeof v === "boolean" ? v : v}`);
      }
    }
  });

  it("saved settings override defaults only where set", () => {
    expect(effectiveSettings("commission.profit_base", { deduct_design: true })).toMatchObject({ deduct_design: true, deduct_courier: true });
    expect(effectiveSettings("commission.profit_base", null)['deduct_design']).toBe(false);
  });
});

describe("Formula Chamber previews use the posting rules", () => {
  const order = { productSales: 1550, discount: 50, deliveryIncome: 80, productCogs: 750, courier: 110, packaging: 30, boosting: 50, design: 0, other: 20 };

  it("default profit base reproduces the brief's order profit of 620", () => {
    const s = effectiveSettings("commission.profit_base", null);
    expect(commissionableProfit(order, s)).toBe(620);
  });

  it("switching a cost off changes the base, nothing else", () => {
    const s = effectiveSettings("commission.profit_base", { deduct_courier: false });
    expect(commissionableProfit(order, s)).toBe(620 + 110);
  });

  it("sales base excludes delivery by default and includes it when switched on", () => {
    const o = { productSales: 1550, discount: 50, deliveryCharge: 80 };
    expect(commissionableSales(o, effectiveSettings("commission.sales_base", null))).toBe(1500);
    expect(commissionableSales(o, effectiveSettings("commission.sales_base", { include_delivery: true }))).toBe(1580);
  });

  it("depreciation preview uses the periods-per-year setting", () => {
    const sample = { opening_nbv: 1000, rate: 0.6, salvage: 0 };
    expect(previewFormula("depreciation.reducing_balance", { periods_per_year: 12 }, sample)).toBe(50);
    expect(previewFormula("depreciation.reducing_balance", { periods_per_year: 4 }, sample)).toBe(150);
  });

  it("preview and posting agree for a reducing-balance asset", () => {
    const posted = assetMonthlyCharge({ method: "reducing_balance", cost: 1000, salvage: 0, usefulLifeYears: null, rate: 0.6, accumulated: 0, periodsPerYear: 12 });
    expect(posted).toBe(previewFormula("depreciation.reducing_balance", { periods_per_year: 12 }, { opening_nbv: 1000, rate: 0.6, salvage: 0 }));
  });
});
