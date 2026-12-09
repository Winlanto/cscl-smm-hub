//r2 file name regex for images, must be a valid UUID and end with .png or .jpg
import { z } from "zod";

const R2_IMAGE_FILENAME_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg)$/;

//check if the given URL is a valid R2 media URL
export function isAllowedR2MediaUrl(url: string, r2PublicUrl: string): boolean {
  const base = r2PublicUrl.trim().replace(/\/+$/, "");
  if (!base.startsWith("https://") && !base.startsWith("http://")) {
    return false;
  }

  const prefix = `${base}/images/`;
  if (!url.startsWith(prefix)) {
    return false;
  }

  const filename = url.slice(prefix.length);
  return R2_IMAGE_FILENAME_REGEX.test(filename);
}

export const POST_CATEGORIES = [
  "ANNOUNCEMENT",
  "STANDINGS",
  "CS2_NEWS",
  "SPONSOR",
] as const;

export function createPostSchema(r2PublicUrl: string) {
  return z.object({
    title: z.string().trim().min(1, "Title is required").max(100),
    category: z.enum(POST_CATEGORIES),
    content: z.string().trim().min(1, "Content is required").max(5000),
    mediaUrls: z
      .array(
        z
          .string()
          .refine(
            (url) => isAllowedR2MediaUrl(url, r2PublicUrl),
            "Invalid R2 image URL",
          ),
      )
      .max(1),
  });
}

export type CreatePostInput = z.input<ReturnType<typeof createPostSchema>>;
export type CreatePostData = z.output<ReturnType<typeof createPostSchema>>;
