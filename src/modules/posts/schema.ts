import { z } from "zod";

//r2 file name regex for images, must be a valid UUID and end with .png or .jpg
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

// Define the allowed post categories from the enum in the database schema. These categories are used for validation in the createPostSchema.
export const POST_CATEGORIES = [
  "ANNOUNCEMENTS",
  "STANDINGS",
  "CS2_NEWS",
  "SPONSOR",
] as const;

//createPostSchema returns a zod schema for creating a post, with the given R2 public URL for validating media URLs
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

// export types for the input and output of createPostSchema
export type CreatePostInput = z.input<ReturnType<typeof createPostSchema>>;
export type CreatePostData = z.output<ReturnType<typeof createPostSchema>>;
