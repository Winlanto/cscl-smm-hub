import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";

import { evaluatePlatformLimits, PLATFORM_REGISTRY } from "@/config/platforms";
import { env } from "@/config/env";
import type {
  PublishPayload,
  PublishResult,
  SocialPlatformAdapter,
} from "./types";

// X adapter, hybrid transport: publishing goes through Buffer's GraphQL API (no X API cost),
// deleting goes through X API v2 with the OAuth 2.0 tokens written by `npm run x:auth`.

const BUFFER_API_URL = "https://api.buffer.com";
const BUFFER_UPLOAD_URL = "https://uploads.buffer.com/uploads/url";
const X_TOKEN_URL = "https://api.x.com/2/oauth2/token";
const X_TWEETS_URL = "https://api.x.com/2/tweets";

const REQUEST_TIMEOUT_MS = 10000;
// Buffer waits up to 60s by default before answering 202, longer than the request timeout
const UPLOAD_WAIT_SECONDS = 5;
const ASSET_POLL_DELAYS_MS = [1000, 2000, 4000] as const;
const DISPATCH_RETRY_DELAY_MS = 2000;
const TOKEN_EXPIRY_MARGIN_MS = 60_000;

const CREATE_POST_MUTATION = `
  mutation CreatePost($input: CreatePostInput!) {
    createPost(input: $input) {
      ... on PostActionSuccess { post { id status } }
      ... on MutationError { message }
    }
  }
`;

const DELETE_POST_MUTATION = `
  mutation DeletePost($input: DeletePostInput!) {
    deletePost(input: $input) {
      ... on DeletePostSuccess { id }
      ... on MutationError { message }
    }
  }
`;

const POST_QUERY = `
  query GetPost($input: PostInput!) {
    post(input: $input) { status externalLink }
  }
`;

const ASSETS_QUERY = `
  query GetAssets($input: AssetsInput!) {
    assets(input: $input) { edges { node { id status } } }
  }
`;

const graphqlEnvelopeSchema = z.object({
  data: z.unknown().optional(),
  errors: z.array(z.object({ message: z.string() })).optional(),
});

const mutationErrorSchema = z.object({ message: z.string() });

const createPostDataSchema = z.object({
  createPost: z.union([
    z.object({ post: z.object({ id: z.string().min(1) }) }),
    mutationErrorSchema,
  ]),
});

const deletePostDataSchema = z.object({
  deletePost: z.union([
    z.object({ id: z.string().min(1) }),
    mutationErrorSchema,
  ]),
});

const postDataSchema = z.object({
  post: z.object({
    status: z.enum([
      "draft",
      "error",
      "needs_approval",
      "scheduled",
      "sending",
      "sent",
    ]),
    externalLink: z.string().nullish(),
  }),
});

const assetSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["ready", "processing", "failed"]),
});

const assetsDataSchema = z.object({
  assets: z.object({ edges: z.array(z.object({ node: assetSchema })) }),
});

const uploadErrorSchema = z.object({ error: z.string().min(1) });

const tokenFileSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  expiresAt: z.number(),
  userId: z.string(),
  username: z.string(),
});

const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_in: z.number().positive(),
});

const deleteTweetResponseSchema = z.object({
  data: z.object({ deleted: z.literal(true) }),
});

type XTokens = z.infer<typeof tokenFileSchema>;
type BufferPost = z.infer<typeof postDataSchema>["post"];

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function callBuffer<T>(
  apiKey: string,
  query: string,
  variables: Record<string, unknown>,
  schema: z.ZodType<T>,
): Promise<Result<T> & { rawResponse?: unknown }> {
  let response: Response;
  try {
    response = await fetch(BUFFER_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return { ok: false, error: "Buffer did not respond." };
  }

  const rawResponse = await readJson(response);
  const envelope = graphqlEnvelopeSchema.safeParse(rawResponse);
  const apiError = envelope.success
    ? envelope.data.errors?.[0]?.message
    : undefined;
  if (!response.ok || apiError !== undefined) {
    return {
      ok: false,
      error: `Buffer API error: ${apiError ?? `HTTP ${response.status}`}`,
      rawResponse,
    };
  }
  const data = schema.safeParse(
    envelope.success ? envelope.data.data : undefined,
  );
  if (!data.success) {
    return {
      ok: false,
      error: "Unexpected response from Buffer.",
      rawResponse,
    };
  }
  return { ok: true, data: data.data, rawResponse };
}

// Polls until Buffer finishes processing an asset
async function waitForAsset(
  apiKey: string,
  organizationId: string,
  assetId: string,
): Promise<Result<string>> {
  for (const delay of ASSET_POLL_DELAYS_MS) {
    await sleep(delay);
    const found = await callBuffer(
      apiKey,
      ASSETS_QUERY,
      { input: { organizationId, ids: [assetId] } },
      assetsDataSchema,
    );
    if (!found.ok) return found;
    const status = found.data.assets.edges.find(
      (edge) => edge.node.id === assetId,
    )?.node.status;
    if (status === "ready") return { ok: true, data: assetId };
    if (status === "failed") {
      return { ok: false, error: "Buffer could not process the banner." };
    }
  }
  return { ok: false, error: "Buffer is still processing the banner." };
}

// Asks Buffer to fetch the banner from its public URL and returns the asset id
async function uploadBanner(
  apiKey: string,
  organizationId: string,
  bannerUrl: string,
): Promise<Result<string>> {
  let response: Response;
  try {
    const filename =
      new URL(bannerUrl).pathname.split("/").pop() || "banner.png";
    response = await fetch(BUFFER_UPLOAD_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Prefer: `wait=${UPLOAD_WAIT_SECONDS}`,
      },
      body: JSON.stringify({
        url: bannerUrl,
        metadata: { filename, organizationId },
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    return { ok: false, error: "Banner upload to Buffer failed." };
  }

  const body = await readJson(response);
  const asset = assetSchema.safeParse(body);
  if (!response.ok || !asset.success || asset.data.status === "failed") {
    const reason = uploadErrorSchema.safeParse(body);
    return {
      ok: false,
      error: `Banner upload to Buffer failed: ${reason.success ? reason.data.error : `HTTP ${response.status}`}`,
    };
  }
  if (asset.data.status === "processing") {
    return waitForAsset(apiKey, organizationId, asset.data.id);
  }
  return { ok: true, data: asset.data.id };
}

async function deleteBufferPost(
  apiKey: string,
  postId: string,
): Promise<boolean> {
  const deleted = await callBuffer(
    apiKey,
    DELETE_POST_MUTATION,
    { input: { id: postId } },
    deletePostDataSchema,
  );
  return deleted.ok && "id" in deleted.data.deletePost;
}

async function loadTokens(): Promise<XTokens | null> {
  try {
    const parsed = tokenFileSchema.safeParse(
      JSON.parse(await readFile(env.X_OAUTH_TOKEN_PATH, "utf8")),
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

// Writes to a temp file first, so a crash never leaves a half-written token file
async function saveTokens(tokens: XTokens): Promise<void> {
  const path = env.X_OAUTH_TOKEN_PATH;
  const tempPath = `${path}.${process.pid}.tmp`;
  await mkdir(dirname(path), { recursive: true });
  try {
    await writeFile(tempPath, JSON.stringify(tokens, null, 2), { mode: 0o600 });
    await rename(tempPath, path);
  } catch (error) {
    await rm(tempPath, { force: true });
    throw error;
  }
}

function isExpiring(tokens: XTokens): boolean {
  return tokens.expiresAt - Date.now() <= TOKEN_EXPIRY_MARGIN_MS;
}

async function requestNewTokens(staleToken: string): Promise<XTokens | null> {
  // Another request may have rotated the pair while this one was waiting
  const current = await loadTokens();
  if (!current) return null;
  if (current.accessToken !== staleToken && !isExpiring(current)) {
    return current;
  }
  if (!env.X_CLIENT_ID || !env.X_CLIENT_SECRET) return null;

  let rotated: XTokens;
  try {
    const credentials = Buffer.from(
      `${env.X_CLIENT_ID}:${env.X_CLIENT_SECRET}`,
    ).toString("base64");
    const response = await fetch(X_TOKEN_URL, {
      method: "POST",
      headers: {
        Authorization: `Basic ${credentials}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: current.refreshToken,
      }).toString(),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const parsed = tokenResponseSchema.safeParse(await readJson(response));
    if (!response.ok || !parsed.success) {
      console.error(
        `X token refresh failed (HTTP ${response.status}). Run npm run x:auth again.`,
      );
      return null;
    }
    rotated = {
      ...current,
      accessToken: parsed.data.access_token,
      refreshToken: parsed.data.refresh_token,
      expiresAt: Date.now() + parsed.data.expires_in * 1000,
    };
  } catch (error) {
    console.error("X token refresh failed:", error);
    return null;
  }

  try {
    await saveTokens(rotated);
  } catch (error) {
    // The old refresh token is already spent, so the file is now stale
    console.error(
      "Could not save rotated X tokens. Run npm run x:auth again.",
      error,
    );
  }
  return rotated;
}

// X refresh tokens are single-use: concurrent callers must share one refresh
let refreshInFlight: Promise<XTokens | null> | null = null;

function refreshTokens(staleToken: string): Promise<XTokens | null> {
  refreshInFlight ??= requestNewTokens(staleToken).finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

async function deleteTweet(tweetId: string): Promise<boolean> {
  let tokens = await loadTokens();
  if (!tokens) return false;
  if (isExpiring(tokens)) {
    tokens = await refreshTokens(tokens.accessToken);
    if (!tokens) return false;
  }

  const send = async (accessToken: string): Promise<Response | null> => {
    try {
      return await fetch(`${X_TWEETS_URL}/${tweetId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      return null;
    }
  };

  let response = await send(tokens.accessToken);
  if (response?.status === 401) {
    const refreshed = await refreshTokens(tokens.accessToken);
    if (!refreshed) return false;
    response = await send(refreshed.accessToken);
  }
  if (!response) return false;
  // A tweet that no longer exists counts as deleted
  if (response.status === 404) return true;
  return (
    response.ok &&
    deleteTweetResponseSchema.safeParse(await readJson(response)).success
  );
}

async function fetchBufferPost(
  apiKey: string,
  postId: string,
): Promise<BufferPost | null> {
  const found = await callBuffer(
    apiKey,
    POST_QUERY,
    { input: { id: postId } },
    postDataSchema,
  );
  return found.ok ? found.data.post : null;
}

function isDispatching(post: BufferPost): boolean {
  return (
    !post.externalLink &&
    (post.status === "scheduled" ||
      post.status === "sending" ||
      post.status === "sent")
  );
}

export const twitterAdapter: SocialPlatformAdapter = {
  platform: "TWITTER",
  editStrategy: PLATFORM_REGISTRY.TWITTER.editStrategy,

  // Uploads the banner (if any) to Buffer, then has Buffer post to X immediately
  async publish(payload: PublishPayload): Promise<PublishResult> {
    const {
      BUFFER_API_KEY: apiKey,
      BUFFER_ORGANIZATION_ID: organizationId,
      BUFFER_X_CHANNEL_ID: channelId,
    } = env;
    if (!apiKey || !organizationId || !channelId) {
      return {
        success: false,
        errorMessage:
          "BUFFER_API_KEY, BUFFER_ORGANIZATION_ID and BUFFER_X_CHANNEL_ID must be configured",
      };
    }
    const bannerUrl = payload.mediaUrls[0];
    const evaluation = evaluatePlatformLimits({
      platform: "TWITTER",
      text: payload.text,
      title: payload.title,
      hasMedia: bannerUrl !== undefined,
    });
    if (!evaluation.isValid) {
      return {
        success: false,
        errorMessage: `Text exceeds the X limit (${evaluation.charCount}/${evaluation.maxChars}).`,
      };
    }

    const assets: Array<{ image: { id: string } }> = [];
    if (bannerUrl !== undefined) {
      const uploaded = await uploadBanner(apiKey, organizationId, bannerUrl);
      if (!uploaded.ok) {
        return { success: false, errorMessage: uploaded.error };
      }
      assets.push({ image: { id: uploaded.data } });
    }

    const created = await callBuffer(
      apiKey,
      CREATE_POST_MUTATION,
      {
        input: {
          channelId,
          text: evaluation.formattedText,
          mode: "shareNow",
          schedulingType: "automatic",
          assets,
        },
      },
      createPostDataSchema,
    );
    if (!created.ok) {
      return {
        success: false,
        errorMessage: `${created.error} Check Buffer before retrying.`,
        rawResponse: created.rawResponse,
      };
    }
    const outcome = created.data.createPost;
    if (!("post" in outcome)) {
      return {
        success: false,
        errorMessage: `Buffer rejected the post: ${outcome.message}`,
        rawResponse: created.rawResponse,
      };
    }
    return {
      success: true,
      externalId: outcome.post.id,
      rawResponse: created.rawResponse,
    };
  },

  // `externalId` is a Buffer post id, or a tweet id when it is purely numeric.
  // Returns false whenever the tweet may still be live, so the id is kept for a retry.
  async delete(externalId: string): Promise<boolean> {
    const id = externalId.trim();
    if (id.length === 0) return false;
    if (/^\d+$/.test(id)) return deleteTweet(id);

    const apiKey = env.BUFFER_API_KEY;
    if (!apiKey) return false;
    let post = await fetchBufferPost(apiKey, id);
    if (post && isDispatching(post)) {
      await sleep(DISPATCH_RETRY_DELAY_MS);
      post = await fetchBufferPost(apiKey, id);
    }
    if (!post) return false;

    if (!post.externalLink) {
      // Mid-dispatch or sent without a link: the tweet may exist, so keep the id
      if (post.status === "sending" || post.status === "sent") return false;
      return deleteBufferPost(apiKey, id);
    }

    const tweetId = /\/status\/(\d+)/.exec(post.externalLink)?.[1];
    if (tweetId === undefined || !(await deleteTweet(tweetId))) return false;
    // Best effort: the tweet is gone even if Buffer keeps its history entry
    await deleteBufferPost(apiKey, id);
    return true;
  },
};
