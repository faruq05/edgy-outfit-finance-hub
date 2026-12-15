// Formula Chamber registry: the editable formulas, their settings, and the variables each one reads.
// Defaults must match the seed in deploy/v2-formulas-setup.sql (a test checks this).
// Preview functions use the same calculation code as the posting rules, so a preview matches what posts.

import { assetMonthlyCharge, netProductSales, orderProfit, round2 } from "./formulas";

export type SettingType = "number" | "boolean";
export interface SettingDef { key: string; label: string; type: SettingType; min?: number }
export interface FormulaDef {
  key: string;
  name: string;
  description: string;
  variables: { name: string; label: string }[];
  settings: SettingDef[];
  defaults: Record<string, number | boolean>;
}

export const FORMULA_DEFAULTS: FormulaDef[] = [
  {
    key: "depreciation.reducing_balance",
    name: "Reducing balance depreciation",
    description: "Monthly charge = opening net book value × annual rate ÷ periods_per_year. Never below salvage.",
    variables: [
      { name: "opening_nbv", label: "Opening net book value" },
      { name: "rate", label: "Annual rate (0–1)" },
      { name: "salvage", label: "Salvage value" },
    ],
    settings: [{ key: "periods_per_year", label: "Monthly charges per year", type: "number", min: 1 }],
    defaults: { periods_per_year: 12 },
  },
  {
    key: "commission.profit_base",
    name: "Commission: profit base",
    description: "Commissionable profit = net product sales + delivery income − product COGS − the direct costs ticked here.",
    variables: [
      { name: "net_product_sales", label: "Net product sales" },
      { name: "delivery_income", label: "Delivery income" },
      { name: "product_cogs", label: "Product COGS" },
      { name: "courier", label: "Courier cost" },
      { name: "packaging", label: "Packaging" },
      { name: "boosting", label: "Boosting" },
      { name: "design", label: "Design" },
      { name: "other", label: "Other direct cost" },
    ],
    settings: [
      { key: "deduct_courier", label: "Deduct courier", type: "boolean" },
      { key: "deduct_packaging", label: "Deduct packaging", type: "boolean" },
      { key: "deduct_boosting", label: "Deduct boosting", type: "boolean" },
      { key: "deduct_design", label: "Deduct design", type: "boolean" },
      { key: "deduct_other", label: "Deduct other direct cost", type: "boolean" },
    ],
    defaults: { deduct_courier: true, deduct_packaging: true, deduct_boosting: true, deduct_design: false, deduct_other: true },
  },
  {
    key: "commission.sales_base",
    name: "Commission: sales base",
    description: "Commissionable net sales = product sales − discount. Delivery charge is included only when switched on.",
    variables: [
      { name: "product_sales", label: "Product sales" },
      { name: "discount", label: "Discount" },
      { name: "delivery_charge", label: "Delivery charge" },
    ],
    settings: [{ key: "include_delivery", label: "Include delivery charge", type: "boolean" }],
    defaults: { include_delivery: false },
  },
];

export const formulaByKey = (key: string) => FORMULA_DEFAULTS.find((f) => f.key === key);

/** Settings after applying the owner's saved values on top of the defaults. */
export function effectiveSettings(key: string, saved: Record<string, unknown> | null | undefined) {
  const def = formulaByKey(key);
  return { ...(def?.defaults ?? {}), ...(saved ?? {}) } as Record<string, number | boolean>;
}

/** Commissionable profit for one order under a profit-base setting set. */
export function commissionableProfit(
  order: {
    productSales: number; discount: number; deliveryIncome: number; productCogs: number;
    courier: number; packaging: number; boosting: number; design: number; other: number;
  },
  s: Record<string, number | boolean>,
): number {
  const direct = [
    s['deduct_courier'] ? order.courier : 0,
    s['deduct_packaging'] ? order.packaging : 0,
    s['deduct_boosting'] ? order.boosting : 0,
    s['deduct_design'] ? order.design : 0,
    s['deduct_other'] ? order.other : 0,
  ];
  return orderProfit({
    netProductSales: netProductSales(order.productSales, order.discount),
    deliveryIncome: order.deliveryIncome,
    productCogs: order.productCogs,
    directCosts: direct,
  });
}

/** Commissionable sales under a sales-base setting set. */
export function commissionableSales(
  order: { productSales: number; discount: number; deliveryCharge: number },
  s: Record<string, number | boolean>,
): number {
  return round2(order.productSales - order.discount + (s['include_delivery'] ? order.deliveryCharge : 0));
}

/** Preview: what the formula would produce for sample inputs, using the settings being edited. */
export function previewFormula(key: string, settings: Record<string, number | boolean>, sample: Record<string, number>): number | null {
  switch (key) {
    case "depreciation.reducing_balance":
      return assetMonthlyCharge({
        method: "reducing_balance",
        cost: sample['opening_nbv'] ?? 0,
        salvage: sample['salvage'] ?? 0,
        usefulLifeYears: null,
        rate: sample['rate'] ?? 0,
        accumulated: 0,
        periodsPerYear: Number(settings['periods_per_year']),
      });
    case "commission.profit_base":
      return commissionableProfit({
        productSales: sample['net_product_sales'] ?? 0, discount: 0, deliveryIncome: sample['delivery_income'] ?? 0,
        productCogs: sample['product_cogs'] ?? 0, courier: sample['courier'] ?? 0, packaging: sample['packaging'] ?? 0,
        boosting: sample['boosting'] ?? 0, design: sample['design'] ?? 0, other: sample['other'] ?? 0,
      }, settings);
    case "commission.sales_base":
      return commissionableSales({ productSales: sample['product_sales'] ?? 0, discount: sample['discount'] ?? 0, deliveryCharge: sample['delivery_charge'] ?? 0 }, settings);
    default:
      return null;
  }
}
