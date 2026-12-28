import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { twitterAdapter } from "./twitter";
import type { PublishPayload } from "./types";

const mocks = vi.hoisted(() => ({
  env: {
    BUFFER_API_KEY: "buffer-key" as string | undefined,
    BUFFER_ORGANIZATION_ID: "org-1" as string | undefined,
    BUFFER_X_CHANNEL_ID: "channel-1" as string | undefined,
    X_CLIENT_ID: "client-id" as string | undefined,
    X_CLIENT_SECRET: "client-secret" as string | undefined,
    X_OAUTH_TOKEN_PATH: "",
  },
}));

vi.mock("@/config/env", () => ({ env: mocks.env }));
vi.mock("node:timers/promises", () => ({ setTimeout: async () => undefined }));

const BANNER_URL = "https://media.example.com/images/banner.png";
const BUFFER_ID = "68a1f2c3d4e5f60718293a4b";
const TWEET_URL = "https://api.x.com/2/tweets/1234567890";

let directory = "";
const fetchMock = vi.fn<typeof fetch>();

function createPayload(
  overrides: Partial<PublishPayload> = {},
): PublishPayload {
  return {
    title: "Matchday",
    text: "Live now",
    mediaUrls: [],
    channelKey: "default",
    ...overrides,
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

const created = () =>
  json({ data: { createPost: { post: { id: BUFFER_ID } } } });
const bufferPost = (status: string, externalLink: string | null = null) =>
  json({ data: { post: { status, externalLink } } });
const sentPost = () =>
  bufferPost("sent", "https://x.com/cscl/status/1234567890");
const bufferDeleted = () =>
  json({ data: { deletePost: { id: BUFFER_ID } } });
const tweetDeleted = () => json({ data: { deleted: true } });
const rotated = () =>
  json({
    access_token: "access-2",
    refresh_token: "refresh-2",
    expires_in: 7200,
  });

function queue(...responses: Response[]) {
  for (const response of responses) fetchMock.mockResolvedValueOnce(response);
}

function urls(): string[] {
  return fetchMock.mock.calls.map(([url]) => String(url));
}

function sentBody(index: number): unknown {
  const body = fetchMock.mock.calls[index]?.[1]?.body;
  return typeof body === "string" ? JSON.parse(body) : undefined;
}

function authorization(index: number): string | null {
  return new Headers(fetchMock.mock.calls[index]?.[1]?.headers).get(
    "Authorization",
  );
}

async function writeTokens(expiresAt = Date.now() + 3_600_000) {
  await writeFile(
    mocks.env.X_OAUTH_TOKEN_PATH,
    JSON.stringify({
      accessToken: "access-1",
      refreshToken: "refresh-1",
      expiresAt,
      userId: "1",
      username: "cscl",
    }),
  );
}

async function storedTokens(): Promise<unknown> {
  return JSON.parse(await readFile(mocks.env.X_OAUTH_TOKEN_PATH, "utf8"));
}

function remove(externalId: string) {
  if (!twitterAdapter.delete) {
    throw new Error("TWITTER adapter does not support delete.");
  }
  return twitterAdapter.delete(externalId);
}

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "x-adapter-"));
  mocks.env.X_OAUTH_TOKEN_PATH = join(directory, "x-oauth.json");
  mocks.env.BUFFER_API_KEY = "buffer-key";
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await rm(directory, { recursive: true, force: true });
});

describe("twitterAdapter.publish", () => {
  it("publishes plain text through Buffer and returns the Buffer post id", async () => {
    queue(created());

    const result = await twitterAdapter.publish(createPayload());

    expect(result).toMatchObject({ success: true, externalId: BUFFER_ID });
    expect(urls()).toEqual(["https://api.buffer.com"]);
    expect(authorization(0)).toBe("Bearer buffer-key");
    expect(sentBody(0)).toMatchObject({
      variables: {
        input: {
          channelId: "channel-1",
          text: "Matchday\n\nLive now",
          mode: "shareNow",
          schedulingType: "automatic",
          assets: [],
        },
      },
    });
    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("uploads the banner, then attaches its asset id", async () => {
    queue(json({ id: "asset-1", status: "ready" }), created());

    const result = await twitterAdapter.publish(
      createPayload({ mediaUrls: [BANNER_URL] }),
    );

    expect(result.success).toBe(true);
    expect(urls()).toEqual([
      "https://uploads.buffer.com/uploads/url",
      "https://api.buffer.com",
    ]);
    expect(sentBody(0)).toEqual({
      url: BANNER_URL,
      metadata: { filename: "banner.png", organizationId: "org-1" },
    });
    expect(sentBody(1)).toMatchObject({
      variables: { input: { assets: [{ image: { id: "asset-1" } }] } },
    });
  });

  it("polls a processing banner until it is ready", async () => {
    const asset = (status: string) =>
      json({
        data: { assets: { edges: [{ node: { id: "asset-1", status } }] } },
      });
    queue(
      json({ id: "asset-1", status: "processing" }, 202),
      asset("processing"),
      asset("ready"),
      created(),
    );

    const result = await twitterAdapter.publish(
      createPayload({ mediaUrls: [BANNER_URL] }),
    );

    expect(result.success).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("does not create a post when the banner upload fails", async () => {
    queue(json({ error: "This site doesn't allow downloading" }, 422));

    const result = await twitterAdapter.publish(
      createPayload({ mediaUrls: [BANNER_URL] }),
    );

    expect(result.success).toBe(false);
    expect(result.errorMessage).toContain("doesn't allow downloading");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports a Buffer mutation error", async () => {
    queue(json({ data: { createPost: { message: "Limit reached" } } }));

    const result = await twitterAdapter.publish(createPayload());

    expect(result.success).toBe(false);
    expect(result.errorMessage).toContain("Limit reached");
  });

  it("fails without calling Buffer when configuration is missing", async () => {
    mocks.env.BUFFER_API_KEY = undefined;

    const result = await twitterAdapter.publish(createPayload());

    expect(result.success).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fails without calling Buffer when the text is too long", async () => {
    const result = await twitterAdapter.publish(
      createPayload({ text: "a".repeat(281) }),
    );

    expect(result.success).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("twitterAdapter.delete", () => {
  it("resolves the tweet id from externalLink, deletes it and cleans up Buffer", async () => {
    await writeTokens();
    queue(sentPost(), tweetDeleted(), bufferDeleted());

    await expect(remove(BUFFER_ID)).resolves.toBe(true);

    expect(urls()).toEqual([
      "https://api.buffer.com",
      TWEET_URL,
      "https://api.buffer.com",
    ]);
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe("DELETE");
    expect(authorization(1)).toBe("Bearer access-1");
  });

  it("treats a missing tweet as deleted", async () => {
    await writeTokens();
    queue(sentPost(), json({}, 404), bufferDeleted());

    await expect(remove(BUFFER_ID)).resolves.toBe(true);
  });

  it("uses a numeric externalId as the tweet id", async () => {
    await writeTokens();
    queue(tweetDeleted());

    await expect(remove("1234567890")).resolves.toBe(true);
    expect(urls()).toEqual([TWEET_URL]);
  });

  it("returns false and leaves Buffer untouched when X refuses", async () => {
    await writeTokens();
    queue(sentPost(), json({ detail: "Forbidden" }, 403));

    await expect(remove(BUFFER_ID)).resolves.toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns false when there is no token file", async () => {
    queue(sentPost());

    await expect(remove(BUFFER_ID)).resolves.toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("cancels a Buffer post that never reached X", async () => {
    queue(bufferPost("scheduled"), bufferPost("error"), bufferDeleted());

    await expect(remove(BUFFER_ID)).resolves.toBe(true);
    expect(urls().every((url) => url === "https://api.buffer.com")).toBe(true);
  });

  it("keeps the id while Buffer is still sending", async () => {
    queue(bufferPost("sending"), bufferPost("sending"));

    await expect(remove(BUFFER_ID)).resolves.toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("refreshes an expiring token and persists the rotated pair", async () => {
    await writeTokens(Date.now() + 30_000);
    queue(rotated(), tweetDeleted());

    await expect(remove("1234567890")).resolves.toBe(true);

    expect(urls()).toEqual(["https://api.x.com/2/oauth2/token", TWEET_URL]);
    expect(authorization(0)).toBe(
      `Basic ${Buffer.from("client-id:client-secret").toString("base64")}`,
    );
    expect(String(fetchMock.mock.calls[0]?.[1]?.body)).toBe(
      "grant_type=refresh_token&refresh_token=refresh-1",
    );
    expect(authorization(1)).toBe("Bearer access-2");
    expect(await storedTokens()).toMatchObject({
      accessToken: "access-2",
      refreshToken: "refresh-2",
      username: "cscl",
    });
  });

  it("refreshes and retries once after a 401", async () => {
    await writeTokens();
    queue(json({}, 401), rotated(), tweetDeleted());

    await expect(remove("1234567890")).resolves.toBe(true);
    expect(authorization(2)).toBe("Bearer access-2");
  });

  it("refreshes only once for concurrent deletes", async () => {
    await writeTokens(Date.now() - 1000);
    fetchMock.mockImplementation(async (url) =>
      String(url).endsWith("/oauth2/token") ? rotated() : tweetDeleted(),
    );

    await expect(Promise.all([remove("1"), remove("2")])).resolves.toEqual([
      true,
      true,
    ]);
    expect(urls().filter((url) => url.endsWith("/oauth2/token"))).toHaveLength(
      1,
    );
  });

  it("returns false when the refresh is rejected", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await writeTokens(Date.now() - 1000);
    queue(json({ error: "invalid_request" }, 400));

    await expect(remove("1234567890")).resolves.toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
