"use server";

import { env } from "@/config/env";
import { db } from "@/lib/db";
import { z } from "zod";
import {
  uploadImageToR2,
  deleteImageFromR2,
  extractR2ImageKey,
} from "@/services/storage/r2";
import { revalidatePath } from "next/cache";

import { MAX_IMAGE_SIZE_BYTES } from "@/services/storage/media";
import {
  createPostSchema,
  type CreatePostInput,
  postIdSchema,
  updateDraftPostSchema,
  type UpdateDraftPostInput,
  deletePostTargetSchema,
  type DeletePostTargetInput,
  editPublishedPostSchema,
  type EditPublishedPostInput,
} from "./schema";
import { getSocialAdapter } from "@/services/social";
import { isActivePostCategory, PLATFORM_REGISTRY } from "@/config/platforms";
import type {
  Post,
  PostStatus,
  PostTarget,
  Prisma,
} from "@/generated/prisma/client";
import type {
  PublishPayload,
  PublishResult,
  SocialPlatformAdapter,
} from "@/services/social/types";

// Define the type for the result of an action
export type ActionResult<T> =
  | { success: true; data: T }
  | { success: false; error: string };

// Define the type for the presigned upload URL response
export type presignedUploadData = {
  putUrl: string;
  publicUrl: string;
};

// for MariaDB, we need to define a type that includes the mediaUrls as an array of strings and the targets as an array of PostTarget objects. This is because MariaDB does not support JSON columns in the same way that PostgreSQL does, so we need to store the mediaUrls and targets in separate columns.
export type PostWithTargets = Omit<Post, "mediaUrls"> & {
  mediaUrls: string[];
  targets: PostTarget[];
};

const storedMediaUrlsSchema = z.array(z.string());

// helper function to clean up unused R2 media files. It takes an array of candidate URLs, filters out the ones that are actually used in the database, and deletes the unused ones from R2.
async function cleanupUnusedR2Media(candidateUrls: string[]): Promise<void> {
  const r2Urls = [
    ...new Set(candidateUrls.filter((url) => extractR2ImageKey(url) !== null)),
  ];
  if (r2Urls.length === 0) return;

  const posts = await db.post.findMany({
    select: { mediaUrls: true },
  });
  const referenced = new Set<string>();
  for (const post of posts) {
    const parsed = storedMediaUrlsSchema.safeParse(post.mediaUrls);
    if (parsed.success) {
      for (const url of parsed.data) {
        referenced.add(url);
      }
    }
  }
  await Promise.allSettled(
    r2Urls
      .filter((url) => !referenced.has(url))
      .map((url) => deleteImageFromR2(url)),
  );
}

// Helper function to convert a value to a Prisma InputJsonValue, handling strings, numbers, booleans, arrays, and objects. This is used to ensure that the data being sent to the database is in the correct format for JSON columns.
function toJsonValue(value: unknown): Prisma.InputJsonValue | null {
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item: unknown) => toJsonValue(item));
  }
  if (typeof value === "object" && value !== null) {
    const record: Record<string, Prisma.InputJsonValue | null> = {};
    for (const [key, item] of Object.entries(value)) {
      if (item !== undefined) record[key] = toJsonValue(item);
    }
    return record;
  }
  return null;
}

// convert a Prisma.JsonValue to a Record<string, unknown> if it's an object, or return undefined otherwise. This is used to extract metadata from the database in a type-safe way.
function toMetadataRecord(
  value: Prisma.JsonValue | null,
): Record<string, unknown> | undefined {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return { ...value };
  }
  return undefined;
}

// Define the schema for the upload request
const uploadRequestSchema = z.object({
  contentType: z.enum(["image/png", "image/jpeg"]),
  contentLength: z.number().min(1).max(MAX_IMAGE_SIZE_BYTES),
});

// Action to get a presigned upload URL for an image
export async function getPresignedUploadUrl(input: {
  contentType: string;
  contentLength: number;
}): Promise<ActionResult<presignedUploadData>> {
  const parsed = uploadRequestSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: "Invalid image format or size (PNG/JPG up to 5 MB only).",
    };
  }

  try {
    const { putUrl, publicUrl } = await uploadImageToR2(
      parsed.data.contentType,
      parsed.data.contentLength,
    );
    return {
      success: true,
      data: { putUrl, publicUrl },
    };
  } catch (error) {
    console.error("Failed to generate R2 presigned URL:", error);
    return {
      success: false,
      error: "Failed to upload image. Please try again later.",
    };
  }
}

// Helper function to publish a post to its targets. It iterates over the targets, uses the appropriate social adapter to publish the content, and updates the database with the results. It also handles partial successes and failures, ensuring that the post's status is updated accordingly.
async function publishPostTargets(
  post: Pick<Post, "id" | "title" | "isSponsored"> & {
    targets: PostTarget[];
  },
  mediaUrls: string[],
): Promise<ActionResult<{ id: string }>> {
  const deliveryResults = await Promise.allSettled(
    post.targets.map(async (target) => {
      const adapter = getSocialAdapter(target.platform);
      const metadata = toMetadataRecord(target.metadata);
      return adapter
        ? adapter.publish({
            title: post.title ?? undefined,
            text: target.content,
            mediaUrls,
            channelKey: target.channelKey,
            isSponsored: post.isSponsored,
            ...(metadata !== undefined ? { metadata } : {}),
          })
        : {
            success: false,
            errorMessage: `Platform ${target.platform} is not active.`,
          };
    }),
  );
  const outcomes = post.targets.map((target, index) => {
    const settled = deliveryResults[index];
    const result: PublishResult =
      settled?.status === "fulfilled"
        ? settled.value
        : { success: false, errorMessage: "Unexpected publish error." };
    return { target, result };
  });

  const publishedCount = outcomes.filter((o) => o.result.success).length;

  const finalStatus: PostStatus =
    publishedCount === post.targets.length
      ? "PUBLISHED"
      : publishedCount > 0
        ? "PARTIAL"
        : "FAILED";

  const writes = await Promise.allSettled([
    ...outcomes.map(({ target, result }) => {
      const apiResponse = toJsonValue(
        result.rawResponse ??
          (result.errorMessage ? { error: result.errorMessage } : null),
      );
      return db.postTarget.update({
        where: { id: target.id },
        data: {
          status: result.success ? "PUBLISHED" : "FAILED",
          externalId: result.success ? (result.externalId ?? null) : null,
          publishedAt: result.success ? new Date() : null,
          ...(apiResponse !== null ? { apiResponse } : {}),
        },
      });
    }),
    db.post.update({ where: { id: post.id }, data: { status: finalStatus } }),
  ]);

  const failedWrites = writes.filter((w) => w.status === "rejected");
  revalidatePath("/");
  revalidatePath("/posts");
  revalidatePath(`/posts/${post.id}`);

  if (failedWrites.length > 0) {
    console.error("Post persistence reconciliation required:", {
      postId: post.id,
      finalStatus,
      deliveries: outcomes.map(({ target, result }) => ({
        platform: target.platform,
        delivered: result.success,
        externalId: result.externalId ?? null,
      })),
      failedWrites,
    });
    return {
      success: false,
      error:
        publishedCount > 0
          ? `Delivered (${finalStatus}), but failed to save DB status (post ${post.id}). Check /posts before retrying.`
          : "Publish failed and status could not be saved.",
    };
  }
  return { success: true, data: { id: post.id } };
}

// Action to create a new post
export async function createPost(
  input: CreatePostInput,
): Promise<ActionResult<{ id: string }>> {
  const parsed = createPostSchema(env.R2_PUBLIC_URL).safeParse(input);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Invalid post data.";
    return { success: false, error: message };
  }
  try {
    // Create the post in the database with its targets and media URLs. The targets are created with a status of "PENDING" until they are published.
    const post = await db.post.create({
      data: {
        title: parsed.data.title,
        category: parsed.data.category,
        isSponsored: parsed.data.isSponsored,
        mediaUrls: parsed.data.mediaUrls,
        status: "DRAFT",
        targets: {
          create: parsed.data.targets.map((target) => {
            const metadata =
              target.metadata !== undefined
                ? toJsonValue(target.metadata)
                : null;
            return {
              platform: target.platform,
              channelKey: target.channelKey,
              content: target.content,
              ...(metadata !== null ? { metadata } : {}),
              status: "PENDING",
            };
          }),
        },
      },
      include: { targets: true },
    });

    // If the intent is "draft", we simply return the post ID and revalidate the posts path.
    if (parsed.data.intent === "draft") {
      revalidatePath("/");
      revalidatePath("/posts");
      revalidatePath(`/posts/${post.id}`);
      return { success: true, data: { id: post.id } };
    }
    return await publishPostTargets(post, parsed.data.mediaUrls);
  } catch (error) {
    console.error("Failed to create post:", error);
    return {
      success: false,
      error: "Failed to create post. Please try again later.",
    };
  }
}

// Action to fetch all posts
export async function getPosts(): Promise<ActionResult<PostWithTargets[]>> {
  try {
    const posts = await db.post.findMany({
      include: { targets: true },
      orderBy: { createdAt: "desc" },
    });
    const normalizedPosts: PostWithTargets[] = [];
    for (const post of posts) {
      const parsedMedia = storedMediaUrlsSchema.safeParse(post.mediaUrls);
      if (!parsedMedia.success) {
        console.error(
          "Invalid mediaUrls JSON in post:",
          post.id,
          parsedMedia.error.issues,
        );
        return {
          success: false,
          error: "Failed to load posts: invalid media data.",
        };
      }
      normalizedPosts.push({ ...post, mediaUrls: parsedMedia.data });
    }

    return { success: true, data: normalizedPosts };
  } catch (error) {
    console.error("Failed to fetch posts:", error);
    return {
      success: false,
      error: "Failed to load posts.",
    };
  }
}

// fetch a single post by ID, including its targets. This function validates the ID, fetches the post from the database, and ensures that the media URLs are valid.
export async function getPostById(
  id: string,
): Promise<ActionResult<PostWithTargets | null>> {
  const parsedId = postIdSchema.safeParse(id);
  if (!parsedId.success) {
    return { success: false, error: "Invalid post ID." };
  }

  try {
    const post = await db.post.findUnique({
      where: { id: parsedId.data },
      include: { targets: true },
    });
    if (!post) {
      return { success: true, data: null };
    }
    const parsedMedia = storedMediaUrlsSchema.safeParse(post.mediaUrls);
    if (!parsedMedia.success) {
      return {
        success: false,
        error: "Failed to load post: invalid media data.",
      };
    }
    return { success: true, data: { ...post, mediaUrls: parsedMedia.data } };
  } catch (error) {
    console.error("Failed to fetch post by ID:", error);
    return {
      success: false,
      error: "Failed to load post.",
    };
  }
}

// Action to update a draft post. It validates the input, checks if the post exists and is in "DRAFT" status, and then attempts to publish it to its targets. If the post is not found or is not a draft, it returns an appropriate error message.
export async function updateDraftPost(
  input: UpdateDraftPostInput,
): Promise<ActionResult<{ id: string }>> {
  const parsed = updateDraftPostSchema(env.R2_PUBLIC_URL).safeParse(input);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Invalid input data.";
    return { success: false, error: message };
  }

  try {
    const existing = await db.post.findUnique({
      where: { id: parsed.data.id },
      select: { status: true, mediaUrls: true },
    });
    if (!existing) {
      return { success: false, error: "Post not found." };
    }
    if (existing.status !== "DRAFT") {
      return {
        success: false,
        error: "Only draft posts can be edited as drafts.",
      };
    }
    const prevMedia = storedMediaUrlsSchema.safeParse(existing.mediaUrls);
    const removedUrls = (prevMedia.success ? prevMedia.data : []).filter(
      (url) => !parsed.data.mediaUrls.includes(url),
    );
    const [, updatedPost] = await db.$transaction([
      db.postTarget.deleteMany({ where: { postId: parsed.data.id } }),
      db.post.update({
        where: { id: parsed.data.id },
        data: {
          title: parsed.data.title,
          category: parsed.data.category,
          isSponsored: parsed.data.isSponsored,
          mediaUrls: parsed.data.mediaUrls,
          targets: {
            create: parsed.data.targets.map((target) => {
              const metadata =
                target.metadata !== undefined
                  ? toJsonValue(target.metadata)
                  : null;
              return {
                platform: target.platform,
                channelKey: target.channelKey,
                content: target.content,
                ...(metadata !== null ? { metadata } : {}),
                status: "PENDING",
              };
            }),
          },
        },
        include: { targets: true },
      }),
    ]);

    await cleanupUnusedR2Media(removedUrls);

    if (parsed.data.intent === "draft") {
      revalidatePath("/");
      revalidatePath("/posts");
      revalidatePath(`/posts/${updatedPost.id}`);
      return { success: true, data: { id: updatedPost.id } };
    }
    return await publishPostTargets(updatedPost, parsed.data.mediaUrls);
  } catch (error) {
    console.error("Failed to update draft post:", error);
    return {
      success: false,
      error: "Failed to update draft post.",
    };
  }
}

// Helper function to recalculate a post's status after some of its targets were removed
function getStatusForRemainingTargets(
  currentStatus: PostStatus,
  remaining: readonly Pick<PostTarget, "status">[],
): PostStatus {
  if (currentStatus === "DRAFT" || remaining.length === 0) return "DRAFT";
  const published = remaining.filter((t) => t.status === "PUBLISHED").length;
  if (published === remaining.length) return "PUBLISHED";
  return published > 0 ? "PARTIAL" : "FAILED";
}

// Action to delete a post. It deletes every published message concurrently. If all succeed, the post and its unused media are removed. Otherwise only the targets whose delete failed are kept (with their externalId), so the action can be retried or the target removed from the Hub only.
export async function deletePost(
  id: string,
): Promise<ActionResult<{ id: string }>> {
  const parsedId = postIdSchema.safeParse(id);
  if (!parsedId.success) {
    return { success: false, error: "Invalid post ID." };
  }
  try {
    const post = await db.post.findUnique({
      where: { id: parsedId.data },
      include: { targets: true },
    });
    if (!post) {
      return { success: false, error: "Post not found." };
    }

    const published = post.targets.filter(
      (t) => t.status === "PUBLISHED" && t.externalId,
    );
    const deletions = await Promise.allSettled(
      published.map(async (target) => {
        const adapter = getSocialAdapter(target.platform);
        if (!adapter?.delete || !target.externalId) return false;
        return adapter.delete(target.externalId, target.channelKey);
      }),
    );
    const failed = published.filter((_target, index) => {
      const settled = deletions[index];
      return settled?.status !== "fulfilled" || !settled.value;
    });

    if (failed.length > 0) {
      const failedIds = new Set(failed.map((t) => t.id));
      const removed = post.targets.filter((t) => !failedIds.has(t.id));
      try {
        await db.$transaction([
          db.postTarget.deleteMany({
            where: { id: { in: removed.map((t) => t.id) } },
          }),
          db.post.update({
            where: { id: post.id },
            data: { status: getStatusForRemainingTargets(post.status, failed) },
          }),
        ]);
      } catch (error) {
        console.error("Post persistence reconciliation required:", {
          postId: post.id,
          removed: removed.map(({ platform, externalId }) => ({
            platform,
            externalId,
          })),
          error,
        });
        return {
          success: false,
          error: "Failed to save the delete result. Run Delete Post again.",
        };
      }
      revalidatePath("/");
      revalidatePath("/posts");
      revalidatePath(`/posts/${post.id}`);
      const platforms = failed
        .map((t) => PLATFORM_REGISTRY[t.platform].label)
        .join(", ");
      return {
        success: false,
        error: `Could not delete from ${platforms}. Try again, or use "Remove from Hub only" if the post is already gone there.`,
      };
    }

    const parsedMedia = storedMediaUrlsSchema.safeParse(post.mediaUrls);
    await db.post.delete({ where: { id: parsedId.data } });
    if (parsedMedia.success) {
      await cleanupUnusedR2Media(parsedMedia.data);
    }
    revalidatePath("/");
    revalidatePath("/posts");
    revalidatePath(`/posts/${post.id}`);
    return { success: true, data: { id: post.id } };
  } catch (error) {
    console.error("Failed to delete post:", error);
    return {
      success: false,
      error: "Failed to delete post.",
    };
  }
}

// Action to delete a specific target from a post. It validates the input, checks if the post and target exist, and attempts to delete the target from the appropriate social platform if it was published (unless skipExternalDelete is set). It then updates the post's status based on the remaining targets and cleans up any unused media files.
export async function deletePostTarget(
  input: DeletePostTargetInput,
): Promise<ActionResult<{ postId: string }>> {
  const parsed = deletePostTargetSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Invalid target id." };
  }
  try {
    const post = await db.post.findUnique({
      where: { id: parsed.data.postId },
      include: { targets: true },
    });
    const target = post?.targets.find((t) => t.id === parsed.data.targetId);
    if (!post || !target) {
      return { success: false, error: "Post or target not found." };
    }
    if (
      !parsed.data.skipExternalDelete &&
      target.status === "PUBLISHED" &&
      target.externalId
    ) {
      const adapter = getSocialAdapter(target.platform);
      if (!adapter) {
        return {
          success: false,
          error: `No adapter found for platform ${target.platform}.`,
        };
      }
      const deleted = await adapter?.delete?.(
        target.externalId,
        target.channelKey,
      );
      if (!deleted) {
        return {
          success: false,
          error: `Failed to delete post from ${target.platform}.`,
        };
      }
    }
    const rest = post.targets.filter((t) => t.id !== parsed.data.targetId);
    const nextStatus = getStatusForRemainingTargets(post.status, rest);

    await db.$transaction([
      db.postTarget.delete({ where: { id: target.id } }),
      db.post.update({ where: { id: post.id }, data: { status: nextStatus } }),
    ]);
    revalidatePath("/");
    revalidatePath("/posts");
    revalidatePath(`/posts/${post.id}`);
    return { success: true, data: { postId: post.id } };
  } catch (error) {
    console.error("Failed to delete post target:", error);
    return {
      success: false,
      error: "Failed to delete post target.",
    };
  }
}

// Action to unpublish a post: removes its messages from the platforms but keeps the post, tab copy and R2 banner as a draft. A target whose delete fails keeps its externalId so the action can be retried.
export async function unpublishPost(
  id: string,
): Promise<ActionResult<{ id: string }>> {
  const parsedId = postIdSchema.safeParse(id);
  if (!parsedId.success) {
    return { success: false, error: "Invalid post ID." };
  }
  try {
    const post = await db.post.findUnique({
      where: { id: parsedId.data },
      include: { targets: true },
    });
    if (!post) {
      return { success: false, error: "Post not found." };
    }
    if (post.status === "DRAFT") {
      return { success: false, error: "Post is already a draft." };
    }

    const deletions = await Promise.allSettled(
      post.targets.map(async (target) => {
        if (target.externalId === null) return true;
        const adapter = getSocialAdapter(target.platform);
        if (!adapter?.delete) return false;
        return adapter.delete(target.externalId, target.channelKey);
      }),
    );
    const outcomes = post.targets.map((target, index) => {
      const settled = deletions[index];
      return {
        target,
        removed: settled?.status === "fulfilled" && settled.value,
      };
    });
    const removed = outcomes.filter((o) => o.removed);
    const failed = outcomes.filter((o) => !o.removed);

    try {
      await db.$transaction([
        ...removed.map(({ target }) =>
          db.postTarget.update({
            where: { id: target.id },
            data: { status: "PENDING", externalId: null, publishedAt: null },
          }),
        ),
        db.post.update({
          where: { id: post.id },
          data: { status: failed.length === 0 ? "DRAFT" : "PARTIAL" },
        }),
      ]);
    } catch (error) {
      console.error("Post persistence reconciliation required:", {
        postId: post.id,
        removed: removed.map(({ target }) => ({
          platform: target.platform,
          externalId: target.externalId,
        })),
        error,
      });
      return {
        success: false,
        error:
          "Failed to save the unpublish result. Run Unpublish to Draft again.",
      };
    }

    revalidatePath("/");
    revalidatePath("/posts");
    revalidatePath(`/posts/${post.id}`);

    if (failed.length > 0) {
      const platforms = failed.map(({ target }) => target.platform).join(", ");
      return {
        success: false,
        error: `Could not delete from ${platforms}. The post is now PARTIAL; try again.`,
      };
    }
    return { success: true, data: { id: post.id } };
  } catch (error) {
    console.error("Failed to unpublish post:", error);
    return { success: false, error: "Failed to unpublish post." };
  }
}

// Helper function to recreate a published message: deletes it, then publishes the new copy. `removed` is true when the old message is gone and no new one replaced it.
async function replacePublishedMessage(
  adapter: SocialPlatformAdapter,
  externalId: string,
  payload: PublishPayload,
): Promise<{ result: PublishResult; removed: boolean }> {
  const deleted = await adapter.delete?.(externalId, payload.channelKey);
  if (!deleted) {
    return {
      result: {
        success: false,
        errorMessage: "Could not delete the old post, so it was not recreated.",
      },
      removed: false,
    };
  }
  try {
    const result = await adapter.publish(payload);
    return { result, removed: !result.success };
  } catch (error) {
    console.error("Failed to republish after delete:", error);
    return {
      result: { success: false, errorMessage: "Unexpected publish error." },
      removed: true,
    };
  }
}

// Action to edit a published post. NATIVE_EDIT targets are updated in place. REPLACE_ON_EDIT targets are deleted and republished only when `recreate` is set, and are otherwise left untouched. It returns an ActionResult indicating success or failure.
export async function editPublishedPost(
  input: EditPublishedPostInput,
): Promise<ActionResult<{ id: string }>> {
  const parsedId = postIdSchema.safeParse(input?.id);
  if (!parsedId.success) {
    return { success: false, error: "Invalid post id." };
  }
  try {
    const post = await db.post.findUnique({
      where: { id: parsedId.data },
      include: { targets: true },
    });
    if (!post) {
      return { success: false, error: "Post not found." };
    }
    if (post.status === "DRAFT") {
      return {
        success: false,
        error: "Use draft update for draft posts.",
      };
    }

    const parsedMedia = storedMediaUrlsSchema.safeParse(post.mediaUrls);
    if (!parsedMedia.success) {
      return {
        success: false,
        error: "Failed to load post: invalid media data.",
      };
    }
    const mediaUrls = parsedMedia.data;
    const parsed = editPublishedPostSchema.safeParse({
      ...input,
      hasMedia: mediaUrls.length > 0,
    });
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "Invalid input data.";
      return { success: false, error: message };
    }
    // An archived category may stay on the post, but cannot be newly picked
    if (
      parsed.data.category !== post.category &&
      !isActivePostCategory(parsed.data.category)
    ) {
      return { success: false, error: "Selected category is archived." };
    }
    for (const existingTarget of post.targets) {
      if (
        existingTarget.status === "PUBLISHED" &&
        !parsed.data.targets.some((t) => t.platform === existingTarget.platform)
      ) {
        return {
          success: false,
          error: `Published target ${existingTarget.platform} cannot be unchecked. Delete it explicitly.`,
        };
      }
    }
    const editTargets: Array<{
      target: PostTarget;
      externalId: string;
      content: string;
      recreate: boolean;
    }> = [];
    for (const item of parsed.data.targets) {
      const existing = post.targets.find((t) => t.platform === item.platform);
      if (
        !existing ||
        existing.status !== "PUBLISHED" ||
        !existing.externalId
      ) {
        return {
          success: false,
          error: `Target ${item.platform} is not published and cannot be edited.`,
        };
      }
      if (
        item.channelKey !== undefined &&
        item.channelKey !== existing.channelKey
      ) {
        return {
          success: false,
          error: `Channel for ${item.platform} cannot be changed after publishing.`,
        };
      }
      // Unchecked "Recreate post": no API call and the saved copy stays as published
      if (
        getSocialAdapter(existing.platform)?.editStrategy ===
          "REPLACE_ON_EDIT" &&
        !item.recreate
      ) {
        continue;
      }
      editTargets.push({
        recreate: item.recreate,
        target: existing,
        externalId: existing.externalId,
        content: item.content,
      });
    }

    const settledEdits = await Promise.allSettled(
      editTargets.map(async ({ target, externalId, content, recreate }) => {
        const adapter = getSocialAdapter(target.platform);
        const metadata = toMetadataRecord(target.metadata);
        const payload: PublishPayload = {
          title: parsed.data.title,
          text: content,
          mediaUrls,
          channelKey: target.channelKey,
          isSponsored: parsed.data.isSponsored ?? post.isSponsored,
          ...(metadata !== undefined ? { metadata } : {}),
        };
        if (adapter?.editStrategy === "REPLACE_ON_EDIT" && recreate) {
          return replacePublishedMessage(adapter, externalId, payload);
        }
        const result: PublishResult =
          adapter?.editStrategy === "NATIVE_EDIT" && adapter.edit
            ? await adapter.edit(externalId, payload)
            : {
                success: false,
                errorMessage: `Platform ${target.platform} does not support native edit.`,
              };
        return { result, removed: false };
      }),
    );

    const outcomes = editTargets.map((item, index) => {
      const settled = settledEdits[index];
      const { result, removed } =
        settled?.status === "fulfilled"
          ? settled.value
          : {
              result: {
                success: false,
                errorMessage: "Unexpected error occurred while editing the post.",
              } satisfies PublishResult,
              removed: false,
            };
      return { ...item, result, removed };
    });

    const failed = outcomes.filter((o) => !o.result.success);
    const lostCount = outcomes.filter((o) => o.removed).length;
    const publishedCount =
      post.targets.filter((t) => t.status === "PUBLISHED").length - lostCount;
    const saveEnvelope =
      outcomes.length === 0 || failed.length < outcomes.length || lostCount > 0;

    const writes = await Promise.allSettled([
      ...outcomes.map(({ target, content, recreate, result, removed }) => {
        const apiResponse = toJsonValue(
          result.rawResponse ??
            (result.success
              ? null
              : {
                  error: result.errorMessage ?? "Edit failed.",
                }),
        );
        return db.postTarget.update({
          where: { id: target.id },
          data: {
            ...(result.success || removed ? { content } : {}),
            ...(recreate && result.success && result.externalId !== undefined
              ? { externalId: result.externalId, publishedAt: new Date() }
              : {}),
            ...(removed
              ? { status: "FAILED", externalId: null, publishedAt: null }
              : {}),
            ...(apiResponse !== null ? { apiResponse } : {}),
          },
        });
      }),
      ...(saveEnvelope
        ? [
            db.post.update({
              where: { id: post.id },
              data: {
                title: parsed.data.title,
                category: parsed.data.category,
                ...(parsed.data.isSponsored !== undefined
                  ? { isSponsored: parsed.data.isSponsored }
                  : {}),
                ...(lostCount > 0
                  ? { status: publishedCount > 0 ? "PARTIAL" : "FAILED" }
                  : {}),
              },
            }),
          ]
        : []),
    ]);

    revalidatePath("/");
    revalidatePath("/posts");
    revalidatePath(`/posts/${post.id}`);

    if (writes.some((w) => w.status === "rejected")) {
      console.error("Post persistence reconciliation required:", {
        postId: post.id,
        edits: outcomes.map(({ target, result, removed }) => ({
          platform: target.platform,
          succeeded: result.success,
          removed,
          externalId: result.externalId ?? null,
        })),
        writes,
      });
      return {
        success: false,
        error: "Edited on platform, but failed to save changes in database.",
      };
    }
    if (failed.length > 0) {
      return {
        success: false,
        error: failed
          .map(
            (o) =>
              `${o.target.platform}: ${o.result.errorMessage ?? "Edit failed."}${o.removed ? " The old post was deleted; use Unpublish to Draft to publish again." : ""}`,
          )
          .join("; "),
      };
    }
    return { success: true, data: { id: post.id } };
  } catch (error) {
    console.error("Failed to edit published post:", error);
    return {
      success: false,
      error: "Failed to edit published post.",
    };
  }
}
