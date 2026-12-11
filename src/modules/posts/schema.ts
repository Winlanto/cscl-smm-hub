import { z } from "zod";
import { ACTIVE_PLATFORMS, evaluatePlatformLimits } from "@/config/platforms";

//r2 file name regex for images, must be a valid UUID and end with .png or .jpg
const R2_IMAGE_FILENAME_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg)$/;

//check if the given URL is a valid R2 media URL
export function isAllowedR2MediaUrl(url: string, r2PublicUrl: string): boolean {
  const base = r2PublicUrl.trim().replace(/\/+$/, "");
  if (!base.startsWith("https://")) {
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

const postTargetInputSchema = z.object({
  platform: z.enum(ACTIVE_PLATFORMS),
  content: z.string().trim().min(1, "Content is required").max(5000),
});

export const SUBMIT_INTENTS = ["draft", "publish"] as const;
export type SubmitIntent = (typeof SUBMIT_INTENTS)[number];

//createPostSchema returns a zod schema for creating a post, with the given R2 public URL for validating media URLs
export function createPostSchema(r2PublicUrl: string) {
  return z
    .object({
      title: z.string().trim().min(1, "Title is required").max(100),
      category: z.enum(POST_CATEGORIES),
      targets: z.array(postTargetInputSchema).max(ACTIVE_PLATFORMS.length),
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
      intent: z.enum(SUBMIT_INTENTS).default("draft"),
    })
    .superRefine((data, ctx) => {
      if (data.intent === "publish" && data.targets.length === 0) {
        ctx.addIssue({
          code: "custom",
          path: ["targets"],
          message: "At least one platform target is required to publish",
        });
      }

      const seen = new Set<string>();
      const hasMedia = data.mediaUrls.length > 0;

      data.targets.forEach((target, index) => {
        if (seen.has(target.platform)) {
          ctx.addIssue({
            code: "custom",
            path: ["targets", index, "platform"],
            message: `Duplicate target for ${target.platform}`,
          });
        }
        seen.add(target.platform);

        const limits = evaluatePlatformLimits({
          platform: target.platform,
          text: target.content,
          title: data.title,
          hasMedia,
        });

        if (limits.isOverCharLimit) {
          ctx.addIssue({
            code: "custom",
            path: ["targets", index, "content"],
            message: `${target.platform} character limit exceeded (${limits.charCount}/${limits.maxChars} chars)`,
          });
        }

        if (limits.isOverLineLimit && limits.maxLines !== null) {
          ctx.addIssue({
            code: "custom",
            path: ["targets", index, "content"],
            message: `${target.platform} line limit exceeded (${limits.lineCount}/${limits.maxLines} lines)`,
          });
        }
      });
    });
}

// export types for the input and output of createPostSchema
export type CreatePostInput = z.input<ReturnType<typeof createPostSchema>>;
export type CreatePostData = z.output<ReturnType<typeof createPostSchema>>;
