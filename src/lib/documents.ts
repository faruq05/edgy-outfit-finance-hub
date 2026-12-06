export const DOCUMENT_LIMIT = 20 * 1024 * 1024;
export async function validateDocument(file: File) {
  if (!file.size || file.size > DOCUMENT_LIMIT) throw new Error("Choose a non-empty file up to 20 MB.");
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const starts = (...signature: number[]) => signature.every((v, i) => bytes[i] === v);
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext === "pdf" && starts(37, 80, 68, 70, 45)) return "application/pdf";
  if (ext === "png" && starts(137, 80, 78, 71, 13, 10, 26, 10)) return "image/png";
  if ((ext === "jpg" || ext === "jpeg") && starts(255, 216, 255)) return "image/jpeg";
  if (ext === "xlsx" && starts(80, 75, 3, 4)) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  throw new Error("Only valid PDF, PNG, JPEG, and XLSX documents are accepted.");
}