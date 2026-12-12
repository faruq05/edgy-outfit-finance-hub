/**
 * Spreadsheet apps run a cell as a formula when its text starts with = + - @ (or a tab/CR before one).
 * Text from records is prefixed with an apostrophe so it always opens as plain text. Real numbers,
 * and text that is only a number such as "-500", are left alone.
 */
export function neutralizeFormula(value: string): string {
  if (/^-?\d+(\.\d+)?$/.test(value.trim())) return value;
  return /^[\s]*[=+\-@]|^[\t\r]/.test(value) ? `'${value}` : value;
}

export function toCSV(headers: string[], rows: (string | number | null | undefined)[][]) {
  const esc = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? "" : typeof v === "number" ? String(v) : neutralizeFormula(String(v));
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers, ...rows].map((r) => r.map(esc).join(",")).join("\n");
}

export function download(filename: string, content: BlobPart, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function exportPDF(title: string, sections: { heading: string; headers: string[]; rows: (string | number)[][] }[]) {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;
  const doc = new jsPDF({ orientation: "landscape" });
  doc.setFontSize(16);
  doc.text(title, 14, 16);
  doc.setFontSize(9);
  doc.text(`Generated ${new Date().toLocaleString()}`, 14, 22);
  let y = 28;
  for (const s of sections) {
    doc.setFontSize(12);
    doc.text(s.heading, 14, y);
    autoTable(doc, {
      startY: y + 3,
      head: [s.headers],
      body: s.rows.map((r) => r.map(String)),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [20, 20, 20], textColor: [215, 255, 54] },
    });
    y = ((doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY ?? y) + 10;
    if (y > 180) {
      doc.addPage();
      y = 16;
    }
  }
  doc.save(`${title.replace(/\s+/g, "_")}.pdf`);
}


export type ReportSection = { heading: string; headers: string[]; rows: (string | number)[][] };

/** One worksheet per section; numbers stay numeric so they can be summed in Excel. */
export async function exportExcel(title: string, sections: ReportSection[]) {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  const used = new Set<string>();
  for (const s of sections) {
    let name = s.heading.replace(/[\\/?*[\]:]/g, " ").slice(0, 28) || "Sheet";
    while (used.has(name)) name = name.slice(0, 26) + " 2";
    used.add(name);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([s.headers, ...s.rows].map((r) => r.map((v) => (typeof v === "string" ? neutralizeFormula(v) : v)))), name);
  }
  XLSX.writeFile(wb, `${title.replace(/\s+/g, "_")}.xlsx`);
}
