import {
  S3Client,
  ListObjectsV2Command,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { env } from "@/config/env";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  AllowedImageMime,
  IMAGE_EXT,
  isValidImageSize,
  isAllowedImageMime,
} from "./media";

// Initialize the S3 client for Cloudflare R2
export const r2Client = new S3Client({
  region: "auto",
  endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
  },
  requestChecksumCalculation: "WHEN_REQUIRED",
  responseChecksumValidation: "WHEN_REQUIRED",
});

/// Generate a presigned PUT URL with signed Content-Type and Content-Length headers
export async function uploadImageToR2(
  contentType: AllowedImageMime,
  contentLength: number,
) {
  if (!isAllowedImageMime(contentType)) {
    throw new Error(
      `Unsupported image mime type(only PNG and JPG are allowed): ${contentType}`,
    );
  }
  if (!isValidImageSize(contentLength)) {
    throw new Error(`Image size must be between 1 and 5 MB: ${contentLength}`);
  }
  const key = `images/${crypto.randomUUID()}.${IMAGE_EXT[contentType]}`;
  const putUrl = await getSignedUrl(
    r2Client,
    new PutObjectCommand({
      Bucket: env.R2_BUCKET_NAME,
      Key: key,
      ContentType: contentType,
      ContentLength: contentLength,
    }),
    {
      expiresIn: 3600,
      signableHeaders: new Set(["content-type", "content-length"]),
    },
  );
  const baseUrl = env.R2_PUBLIC_URL.replace(/\/+$/, "");
  return {
    putUrl,
    publicUrl: `${baseUrl}/${key}`,
    key,
  };
}

// Check if the R2 connection is valid by listing objects in the bucket
export async function checkR2Connection(): Promise<boolean> {
  try {
    const command = new ListObjectsV2Command({
      Bucket: env.R2_BUCKET_NAME,
      MaxKeys: 1,
    });
    await r2Client.send(command, { abortSignal: AbortSignal.timeout(10000) });
    return true;
  } catch (error) {
    console.error("Error checking R2 connection:", error);
    return false;
  }
}
