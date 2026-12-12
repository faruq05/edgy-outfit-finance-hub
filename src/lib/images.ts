export const IMAGE_LIMIT = 5 * 1024 * 1024;

/** Reads the first bytes of a file (FileReader works in every browser and in the test environment). */
const readHead = (file: File, bytes: number) =>
  new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(new Error("Could not read the image."));
    reader.readAsArrayBuffer(file.slice(0, bytes));
  });

/** Accepts only real PNG, JPEG or WebP files (checked by file signature, not just the name) up to 5 MB. */
export async function validateImage(file: File): Promise<{ ext: string; mime: string }> {
  if (!file.size || file.size > IMAGE_LIMIT) throw new Error("Choose a non-empty image up to 5 MB.");
  const b = new Uint8Array(await readHead(file, 12));
  const starts = (...sig: number[]) => sig.every((v, i) => b[i] === v);
  if (starts(137, 80, 78, 71, 13, 10, 26, 10)) return { ext: "png", mime: "image/png" };
  if (starts(255, 216, 255)) return { ext: "jpg", mime: "image/jpeg" };
  // WebP: "RIFF" .... "WEBP"
  if (starts(82, 73, 70, 70) && b[8] === 87 && b[9] === 69 && b[10] === 66 && b[11] === 80) return { ext: "webp", mime: "image/webp" };
  throw new Error("Only PNG, JPEG or WebP images are accepted.");
}
