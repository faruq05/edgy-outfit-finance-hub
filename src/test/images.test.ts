import { describe, expect, it } from "vitest";
import { IMAGE_LIMIT, validateImage } from "@/lib/images";

const file = (bytes: number[], name: string, size = bytes.length) => new File([new Uint8Array(bytes), new Uint8Array(Math.max(0, size - bytes.length))], name);

describe("product image validation", () => {
  it("accepts PNG, JPEG and WebP by signature", async () => {
    expect(await validateImage(file([137, 80, 78, 71, 13, 10, 26, 10], "a.png"))).toEqual({ ext: "png", mime: "image/png" });
    expect(await validateImage(file([255, 216, 255, 224], "a.jpg"))).toEqual({ ext: "jpg", mime: "image/jpeg" });
    expect(await validateImage(file([82, 73, 70, 70, 0, 0, 0, 0, 87, 69, 66, 80], "a.webp"))).toEqual({ ext: "webp", mime: "image/webp" });
  });
  it("rejects other content even if renamed to .png, and oversized or empty files", async () => {
    await expect(validateImage(file([37, 80, 68, 70, 45], "fake.png"))).rejects.toThrow(/PNG, JPEG or WebP/);
    await expect(validateImage(file([137, 80, 78, 71, 13, 10, 26, 10], "big.png", IMAGE_LIMIT + 1))).rejects.toThrow(/5 MB/);
    await expect(validateImage(new File([], "empty.png"))).rejects.toThrow(/non-empty/);
  });
});
