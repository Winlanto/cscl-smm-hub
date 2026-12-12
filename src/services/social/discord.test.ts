import { afterEach, describe, expect, it, vi } from "vitest";
import { discordAdapter } from "./discord";
import type { PublishPayload, PublishResult } from "./types";

vi.mock("@/config/env", () => ({
  env: { DISCORD_WEBHOOK_URL: "https://discord.com/api/webhooks/1/token" },
}));

vi.mock("@/config/platforms", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/config/platforms")>();
  return {
    ...actual,
    getDiscordChannelByKey: (key: string) => {
      const channel = actual.getDiscordChannelByKey(key);
      return key === "announcements" && channel
        ? { ...channel, archived: true }
        : channel;
    },
  };
});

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

function editDiscord(
  externalId: string,
  payload: PublishPayload,
): Promise<PublishResult> {
  const edit = discordAdapter.edit;
  if (!edit) {
    throw new Error("Discord adapter does not support edit.");
  }
  return edit(externalId, payload);
}

function deleteDiscord(externalId: string, channelKey: string): Promise<boolean> {
  const remove = discordAdapter.delete;
  if (!remove) {
    throw new Error("Discord adapter does not support delete.");
  }
  return remove(externalId, channelKey);
}

describe("discordAdapter.publish", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sends ?wait=true, H1 title, and banner embed", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response('{"id":"msg-999"}', { status: 200 }));

    const res = await discordAdapter.publish({
      title: "Matchday",
      text: "Live now",
      mediaUrls: ["https://pub-test.r2.dev/images/a.png"],
      channelKey: "default",
    });

    expect(res).toMatchObject({ success: true, externalId: "msg-999" });
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://discord.com/api/webhooks/1/token?wait=true",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          content: "# Matchday\n\nLive now",
          embeds: [{ image: { url: "https://pub-test.r2.dev/images/a.png" } }],
        }),
      }),
    );
  });
  it("returns structured failure on Discord 400 without throwing", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response('{"message":"Bad payload"}', { status: 400 }),
    );
    const res = await discordAdapter.publish({
      text: "Hello",
      mediaUrls: [],
      channelKey: "default",
    });
    expect(res.success).toBe(false);
    expect(res.errorMessage).toBe("Discord API error (400): Bad payload");
  });

  it("blocks empty payload before calling fetch", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const res = await discordAdapter.publish({
      text: "   ",
      mediaUrls: [],
      channelKey: "default",
    });
    expect(res.success).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("discordAdapter.edit", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("patches the encoded message URL with formatted text and embeds", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response('{"id":"message/42 ?"}', { status: 200 }));

    const res = await editDiscord("message/42 ?", {
      ...createPayload(),
      mediaUrls: ["https://pub-test.r2.dev/images/a.png"],
    });

    expect(res).toMatchObject({ success: true, externalId: "message/42 ?" });
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://discord.com/api/webhooks/1/token/messages/message%2F42%20%3F",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({
          content: "# Matchday\n\nLive now",
          embeds: [
            { image: { url: "https://pub-test.r2.dev/images/a.png" } },
          ],
        }),
      }),
    );
    expect(fetchSpy.mock.calls[0]?.[0]).not.toContain("wait=true");
  });

  it("clears content for a banner-only edit", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response('{"id":"msg-123"}', { status: 200 }));

    await editDiscord(
      "msg-123",
      createPayload({
        title: "  ",
        text: " \n ",
        mediaUrls: ["https://pub-test.r2.dev/images/a.png"],
      }),
    );

    expect(fetchSpy).toHaveBeenCalledWith(
      "https://discord.com/api/webhooks/1/token/messages/msg-123",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({
          content: null,
          embeds: [
            { image: { url: "https://pub-test.r2.dev/images/a.png" } },
          ],
        }),
      }),
    );
  });

  it("sends an empty embeds array when media URLs are absent", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response('{"id":"msg-123"}', { status: 200 }));

    await editDiscord("msg-123", createPayload());

    expect(fetchSpy).toHaveBeenCalledWith(
      "https://discord.com/api/webhooks/1/token/messages/msg-123",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({
          content: "# Matchday\n\nLive now",
          embeds: [],
        }),
      }),
    );
  });

  it.each([
    {
      name: "blank external ID",
      externalId: " \t ",
      payload: createPayload(),
    },
    {
      name: "no text or media",
      externalId: "msg-123",
      payload: createPayload({ title: " ", text: "\n" }),
    },
    {
      name: "character limit exceeded",
      externalId: "msg-123",
      payload: createPayload({ title: "", text: "a".repeat(2001) }),
    },
    {
      name: "unknown channel",
      externalId: "msg-123",
      payload: createPayload({ channelKey: "unknown" }),
    },
    {
      name: "archived channel",
      externalId: "msg-123",
      payload: createPayload({ channelKey: "announcements" }),
    },
  ])("rejects $name before calling fetch", async ({ externalId, payload }) => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const res = await editDiscord(externalId, payload);

    expect(res.success).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each([
    { status: 404, body: '{"message":"Unknown Message"}' },
    { status: 500, body: '{"message":"Internal Server Error"}' },
  ])("returns a structured failure on HTTP $status", async ({ status, body }) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(body, { status }),
    );

    const res = await editDiscord("msg-123", createPayload());

    expect(res.success).toBe(false);
    expect(res.errorMessage).toBeTypeOf("string");
  });

  it("returns a structured failure on network error without throwing", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));

    const res = await editDiscord("msg-123", createPayload());

    expect(res.success).toBe(false);
    expect(res.errorMessage).toContain("Discord request failed: offline");
  });
});

describe("discordAdapter.delete", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("deletes the encoded message URL and succeeds on 204 No Content", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 204 }));

    const res = await deleteDiscord("message/42 ?", "default");

    expect(res).toBe(true);
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://discord.com/api/webhooks/1/token/messages/message%2F42%20%3F",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("treats 404 Not Found as an idempotent success", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(null, { status: 404 }),
    );

    const res = await deleteDiscord("msg-123", "default");

    expect(res).toBe(true);
  });

  it.each([
    { status: 500 },
    { status: 401 },
  ])("returns false on HTTP $status", async ({ status }) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(null, { status }),
    );

    const res = await deleteDiscord("msg-123", "default");

    expect(res).toBe(false);
  });

  it("returns false on network failure", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));

    const res = await deleteDiscord("msg-123", "default");

    expect(res).toBe(false);
  });

  it.each([
    { name: "blank external ID", externalId: " \t ", channelKey: "default" },
    { name: "unknown channel", externalId: "msg-123", channelKey: "unknown" },
    {
      name: "archived channel",
      externalId: "msg-123",
      channelKey: "announcements",
    },
  ])("returns false for $name without calling fetch", async ({
    externalId,
    channelKey,
  }) => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const res = await deleteDiscord(externalId, channelKey);

    expect(res).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
