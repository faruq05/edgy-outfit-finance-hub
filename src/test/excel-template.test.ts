import { describe, expect, it } from "vitest";
import { read, utils } from "xlsx";
import { buildImportTemplate, TEMPLATE_SHEETS } from "@/lib/excel-template";
import { parseWorkbook, sectionCounts } from "@/lib/excel-import";

describe("import template", () => {
  it("has the sheets and headers the importer reads", () => {
    const wb = read(buildImportTemplate(), { type: "array" });
    expect(wb.SheetNames).toContain("READ ME");
    for (const s of TEMPLATE_SHEETS) {
      expect(wb.SheetNames).toContain(s.name);
      const sheet = wb.Sheets[s.name];
      expect(sheet).toBeDefined();
      const header =
        (sheet ? utils.sheet_to_json<string[]>(sheet, { header: 1 })[0] : undefined) ?? [];
      expect(header.slice(0, s.headers.length)).toEqual(s.headers);
    }
  });

  it("the example rows parse with the importer", () => {
    const payload = parseWorkbook(buildImportTemplate());
    const counts = Object.fromEntries(sectionCounts(payload).map((c) => [c.section, c.count]));
    expect(counts["products"]).toBe(1);
    expect(counts["orders"]).toBe(1);
    expect(counts["capital"]).toBe(1);
  });
});
