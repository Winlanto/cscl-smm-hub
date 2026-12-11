import { afterEach, describe, expect, it, vi } from "vitest";
import { discordAdapter } from "./discord";

vi.mock("@/config/env", () => ({
  env: { DISCORD_WEBHOOK_URL: "https://discord.com/api/webhooks/1/token" },
}));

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
