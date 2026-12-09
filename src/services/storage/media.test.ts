import { describe, expect, it } from "vitest";
import {
  isAllowedImageMime,
  isValidImageSize,
  MAX_IMAGE_SIZE_BYTES,
  detectImageMimeFromBytes,
} from "./media";

// isAllowedImageMime tests
describe("isAllowedImageMime", () => {
  it("allows only image/png and image/jpeg", () => {
    expect(isAllowedImageMime("image/png")).toBe(true);
    expect(isAllowedImageMime("image/jpeg")).toBe(true);
  });

  it("rejects webp, svg, executables, empty strings, and prototype keys", () => {
    expect(isAllowedImageMime("image/webp")).toBe(false);
    expect(isAllowedImageMime("image/svg+xml")).toBe(false);
    expect(isAllowedImageMime("application/x-msdownload")).toBe(false);
    expect(isAllowedImageMime("")).toBe(false);
    expect(isAllowedImageMime("toString")).toBe(false);
  });
});

// isValidImageSize tests
describe("isValidImageSize", () => {
  it("allows sizes between 1 byte and 5 MB inclusive", () => {
    expect(isValidImageSize(1)).toBe(true);
    expect(isValidImageSize(1024)).toBe(true);
    expect(isValidImageSize(MAX_IMAGE_SIZE_BYTES)).toBe(true);
  });

  it("rejects 0 bytes, negatives, > 5 MB, floats, and NaN", () => {
    expect(isValidImageSize(0)).toBe(false);
    expect(isValidImageSize(-100)).toBe(false);
    expect(isValidImageSize(MAX_IMAGE_SIZE_BYTES + 1)).toBe(false);
    expect(isValidImageSize(1.5)).toBe(false);
    expect(isValidImageSize(Number.NaN)).toBe(false);
  });
});

// detectImageMimeFromBytes tests
describe("detectImageMimeFromBytes", () => {
  it("detects valid PNG magic bytes", () => {
    const pngHeader = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
    ]);
    expect(detectImageMimeFromBytes(pngHeader)).toBe("image/png");
  });

  it("detects valid JPEG magic bytes", () => {
    const jpegHeader = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    expect(detectImageMimeFromBytes(jpegHeader)).toBe("image/jpeg");
  });

  it("returns null for WebP, SVG, EXE, truncated headers, and empty bytes", () => {
    const webpHeader = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);
    const svgHeader = new Uint8Array([0x3c, 0x73, 0x76, 0x67]);
    const exeHeader = new Uint8Array([0x4d, 0x5a, 0x90, 0x00]);
    const truncatedPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

    expect(detectImageMimeFromBytes(webpHeader)).toBeNull();
    expect(detectImageMimeFromBytes(svgHeader)).toBeNull();
    expect(detectImageMimeFromBytes(exeHeader)).toBeNull();
    expect(detectImageMimeFromBytes(truncatedPng)).toBeNull();
    expect(detectImageMimeFromBytes(new Uint8Array([]))).toBeNull();
  });
});
