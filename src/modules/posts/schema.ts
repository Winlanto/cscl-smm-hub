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

export const postIdSchema = z.string().trim().min(1, "ID is required").max(191);

const postTargetInputSchema = z.object({
  platform: z.enum(ACTIVE_PLATFORMS),
  content: z.string().trim().min(1, "Content is required").max(5000),
});

type PostTargetInput = z.infer<typeof postTargetInputSchema>;

interface TargetValidationIssue {
  path: (string | number)[];
  message: string;
}

function getTargetValidationIssues(
  targets: readonly PostTargetInput[],
  title: string,
  hasMedia: boolean,
): TargetValidationIssue[] {
  const issues: TargetValidationIssue[] = [];
  const seen = new Set<string>();

  targets.forEach((target, index) => {
    if (seen.has(target.platform)) {
      issues.push({
        path: ["targets", index, "platform"],
        message: `Duplicate target for ${target.platform}`,
      });
    }
    seen.add(target.platform);

    const limits = evaluatePlatformLimits({
      platform: target.platform,
      text: target.content,
      title,
      hasMedia,
    });

    if (limits.isOverCharLimit) {
      issues.push({
        path: ["targets", index, "content"],
        message: `${target.platform} character limit exceeded (${limits.charCount}/${limits.maxChars} chars)`,
      });
    }

    if (limits.isOverLineLimit && limits.maxLines !== null) {
      issues.push({
        path: ["targets", index, "content"],
        message: `${target.platform} line limit exceeded (${limits.lineCount}/${limits.maxLines} lines)`,
      });
    }
  });

  return issues;
}

function addTargetValidationIssues(
  targets: readonly PostTargetInput[],
  title: string,
  hasMedia: boolean,
  ctx: z.RefinementCtx,
): void {
  getTargetValidationIssues(targets, title, hasMedia).forEach((issue) => {
    ctx.addIssue({
      code: "custom",
      path: issue.path,
      message: issue.message,
    });
  });
}

function createPostShape(r2PublicUrl: string) {
  return {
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
  };
}

function addCreatePostValidationIssues(
  data: {
    title: string;
    targets: PostTargetInput[];
    mediaUrls: string[];
    intent: SubmitIntent;
  },
  ctx: z.RefinementCtx,
): void {
  if (data.intent === "publish" && data.targets.length === 0) {
    ctx.addIssue({
      code: "custom",
      path: ["targets"],
      message: "At least one platform target is required to publish",
    });
  }

  addTargetValidationIssues(
    data.targets,
    data.title,
    data.mediaUrls.length > 0,
    ctx,
  );
}

export const SUBMIT_INTENTS = ["draft", "publish"] as const;
export type SubmitIntent = (typeof SUBMIT_INTENTS)[number];

//createPostSchema returns a zod schema for creating a post, with the given R2 public URL for validating media URLs
export function createPostSchema(r2PublicUrl: string) {
  return z
    .object(createPostShape(r2PublicUrl))
    .superRefine(addCreatePostValidationIssues);
}

// export types for the input and output of createPostSchema
export type CreatePostInput = z.input<ReturnType<typeof createPostSchema>>;
export type CreatePostData = z.output<ReturnType<typeof createPostSchema>>;

export function updateDraftPostSchema(r2PublicUrl: string) {
  return z
    .object({
      ...createPostShape(r2PublicUrl),
      id: postIdSchema,
    })
    .superRefine(addCreatePostValidationIssues);
}

export type UpdateDraftPostInput = z.input<
  ReturnType<typeof updateDraftPostSchema>
>;
export type UpdateDraftPostData = z.output<
  ReturnType<typeof updateDraftPostSchema>
>;

export const editPublishedPostSchema = z
  .object({
    id: postIdSchema,
    title: z.string().trim().min(1, "Title is required").max(100),
    category: z.enum(POST_CATEGORIES),
    hasMedia: z.boolean(),
    targets: z
      .array(postTargetInputSchema)
      .min(1, "At least one platform target is required")
      .max(ACTIVE_PLATFORMS.length),
  })
  .superRefine((data, ctx) => {
    addTargetValidationIssues(data.targets, data.title, data.hasMedia, ctx);
  });

export type EditPublishedPostInput = z.input<typeof editPublishedPostSchema>;
export type EditPublishedPostData = z.output<typeof editPublishedPostSchema>;

export const deletePostTargetSchema = z.object({
  postId: postIdSchema,
  targetId: postIdSchema,
});

export type DeletePostTargetInput = z.input<typeof deletePostTargetSchema>;
export type DeletePostTargetData = z.output<typeof deletePostTargetSchema>;
