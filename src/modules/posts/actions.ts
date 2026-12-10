"use server";

import { env } from "@/config/env";
import { db } from "@/lib/db";
import { z } from "zod";
import { uploadImageToR2 } from "@/services/storage/r2";
import { revalidatePath } from "next/cache";

import { MAX_IMAGE_SIZE_BYTES } from "@/services/storage/media";
import { createPostSchema, type CreatePostInput } from "./schema";
import type { Post, PostTarget } from "@/generated/prisma/client";

// Define the type for the result of an action
export type ActionResult<T> = {
  success: boolean;
  data?: T;
  error?: string;
};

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

// Helper function to parse mediaUrls from the database and filter out any non-string values
function parseMediaUrls(value: Post["mediaUrls"]): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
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

// Action to create a new post
export async function createPost(
  input: CreatePostInput,
): Promise<ActionResult<{ id: string }>> {
  // Implementation for creating a post
  const parsed = createPostSchema(env.R2_PUBLIC_URL).safeParse(input);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Invalid post data.";
    return { success: false, error: message };
  }

  try {
    const post = await db.post.create({
      data: {
        title: parsed.data.title,
        category: parsed.data.category,
        mediaUrls: parsed.data.mediaUrls,
        targets: {
          create: {
            platform: "DISCORD",
            content: parsed.data.content,
          },
        },
      },
      select: { id: true },
    });

    revalidatePath("/posts");
    return { success: true, data: post };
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
    const normalizedPosts: PostWithTargets[] = posts.map((post) => ({
      ...post,
      mediaUrls: parseMediaUrls(post.mediaUrls),
    }));

    return { success: true, data: normalizedPosts };
  } catch (error) {
    console.error("Failed to fetch posts:", error);
    return {
      success: false,
      error: "Failed to load posts.",
    };
  }
}
