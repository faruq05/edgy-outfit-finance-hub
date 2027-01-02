import { describe, expect, it } from "vitest";
import { pct, investmentType, investorType } from "@/lib/v3-equity";

describe("shareholder display", () => {
  it("shows two decimals of the stored precision", () => {
    expect(pct(18.42105263)).toBe("18.42%");
    expect(pct("26.31578947368421")).toBe("26.32%");
    expect(pct(25)).toBe("25.00%");
  });
  it("names the three investment types and both investor types", () => {
    expect(["opening", "new", "loan"].map((entry_type) => investmentType({ entry_type }))).toEqual(["Opening investment", "New equity investment", "Shareholder loan"]);
    expect([investorType({ investor_type: "new" }), investorType({ investor_type: "existing" })]).toEqual(["New investor", "Existing shareholder"]);
  });
});
