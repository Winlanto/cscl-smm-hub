//allowed image mime types and their corresponding file extensions
export const IMAGE_EXT = {
  "image/png": "png",
  "image/jpeg": "jpg",
} as const;

// Define the allowed image mime types.
export type AllowedImageMime = keyof typeof IMAGE_EXT;

//check if the given mime type is an allowed image mime type
export function isAllowedImageMime(mime: string): mime is AllowedImageMime {
  return Object.prototype.hasOwnProperty.call(IMAGE_EXT, mime);
}

//check if the image size is valid (between 1 byte and 5 MB)
export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export function isValidImageSize(size: number): boolean {
  return Number.isInteger(size) && size >= 1 && size <= MAX_IMAGE_SIZE_BYTES;
}

//detect the mime type of an image from its magic bytes
const PNG_MAGIC_BYTES = [
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
] as const;
const JPEG_MAGIC_BYTES = [0xff, 0xd8, 0xff] as const;

//helper function to check if the given bytes start with the specified signature
function startsWithBytes(
  bytes: Uint8Array,
  signature: readonly number[],
): boolean {
  if (bytes.length < signature.length) {
    return false;
  }
  return signature.every((byte, index) => bytes[index] === byte);
}

//detect the mime type of an image from its magic bytes
export function detectImageMimeFromBytes(
  bytes: Uint8Array,
): AllowedImageMime | null {
  if (startsWithBytes(bytes, PNG_MAGIC_BYTES)) {
    return "image/png";
  }
  if (startsWithBytes(bytes, JPEG_MAGIC_BYTES)) {
    return "image/jpeg";
  }
  return null;
}
