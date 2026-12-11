import { afterEach, describe, expect, it, vi } from "vitest";
import { evaluatePlatformLimits } from "@/config/platforms";
import { formatTelegramHtml, telegramAdapter } from "./telegram";

vi.mock("@/config/env", () => ({
  env: {
    TELEGRAM_BOT_TOKEN: "test-token",
    TELEGRAM_CHAT_ID: "test-chat",
  },
}));

describe("formatTelegramHtml", () => {
  it("escapes HTML characters", () => {
    expect(formatTelegramHtml("left <tag> & right > end")).toBe(
      "left &lt;tag&gt; &amp; right &gt; end",
    );
  });

  it.each([
    ["**bold**", "<b>bold</b>"],
    ["*italic*", "<i>italic</i>"],
    ["_italic_", "<i>italic</i>"],
    ["~~strike~~", "<s>strike</s>"],
    ["`code`", "<code>code</code>"],
    ["```\npreformatted\n```", "<pre>preformatted</pre>"],
    ["> blockquote", "<blockquote>blockquote</blockquote>"],
    [
      "[label](https://example.com/snake_case)",
      '<a href="https://example.com/snake_case">label</a>',
    ],
  ])("formats %s", (markdown, expected) => {
    expect(formatTelegramHtml(markdown)).toBe(expected);
  });

  it("preserves underscores in plain text and URLs", () => {
    expect(
      formatTelegramHtml(
        "snake_case https://example.com/snake_case?a_b=c_d",
      ),
    ).toBe("snake_case https://example.com/snake_case?a_b=c_d");
  });
});

describe("evaluatePlatformLimits for Telegram", () => {
  it("enforces 4096 characters without media", () => {
    const valid = evaluatePlatformLimits({
      platform: "TELEGRAM",
      text: "x".repeat(4096),
    });
    const invalid = evaluatePlatformLimits({
      platform: "TELEGRAM",
      text: "x".repeat(4097),
    });

    expect(valid.maxChars).toBe(4096);
    expect(valid.charCount).toBe(4096);
    expect(valid.isValid).toBe(true);
    expect(invalid.isOverCharLimit).toBe(true);
    expect(invalid.isValid).toBe(false);
  });

  it("enforces 1024 characters with media", () => {
    const valid = evaluatePlatformLimits({
      platform: "TELEGRAM",
      text: "x".repeat(1024),
      hasMedia: true,
    });
    const invalid = evaluatePlatformLimits({
      platform: "TELEGRAM",
      text: "x".repeat(1025),
      hasMedia: true,
    });

    expect(valid.maxChars).toBe(1024);
    expect(valid.charCount).toBe(1024);
    expect(valid.isValid).toBe(true);
    expect(invalid.isOverCharLimit).toBe(true);
    expect(invalid.isValid).toBe(false);
  });

  it("counts visible rendered text instead of Markdown syntax and link URLs", () => {
    const evaluation = evaluatePlatformLimits({
      platform: "TELEGRAM",
      text:
        "**bold** [label](https://example.com/a_b) _italic_ `code` ~~gone~~",
    });

    expect(evaluation.formattedText).toBe(
      "**bold** [label](https://example.com/a_b) _italic_ `code` ~~gone~~",
    );
    expect(evaluation.charCount).toBe(27);
  });
});

describe("telegramAdapter.publish", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sends a formatted text message and converts message_id to a string", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response('{"ok":true,"result":{"message_id":123}}', {
          status: 200,
        }),
      );

    const result = await telegramAdapter.publish({
      text: "**Hello**",
      mediaUrls: [],
      channelKey: "default",
    });

    expect(result).toMatchObject({ success: true, externalId: "123" });
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://api.telegram.org/bottest-token/sendMessage",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          chat_id: "test-chat",
          text: "<b>Hello</b>",
          parse_mode: "HTML",
        }),
      }),
    );
  });

  it("sends a photo with formatted caption and rejects an over-limit caption before fetch", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response('{"ok":true,"result":{"message_id":456}}', {
          status: 200,
        }),
      );

    const result = await telegramAdapter.publish({
      text: "**Caption**",
      mediaUrls: ["https://pub-test.r2.dev/images/banner.png"],
      channelKey: "default",
    });

    expect(result).toMatchObject({ success: true, externalId: "456" });
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://api.telegram.org/bottest-token/sendPhoto",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          chat_id: "test-chat",
          photo: "https://pub-test.r2.dev/images/banner.png",
          caption: "<b>Caption</b>",
          parse_mode: "HTML",
        }),
      }),
    );

    fetchSpy.mockClear();
    const invalidResult = await telegramAdapter.publish({
      text: "x".repeat(1025),
      mediaUrls: ["https://pub-test.r2.dev/images/banner.png"],
      channelKey: "default",
    });

    expect(invalidResult.success).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("returns a structured failure for an empty payload without calling fetch", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const result = await telegramAdapter.publish({
      text: "   ",
      mediaUrls: [],
      channelKey: "default",
    });

    expect(result.success).toBe(false);
    expect(result.errorMessage).toBe(
      "Telegram post must contain text or a banner image.",
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("returns a structured failure for an HTTP 400 response", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response('{"ok":false,"description":"Bad request"}', { status: 400 }),
    );

    const result = await telegramAdapter.publish({
      text: "Hello",
      mediaUrls: [],
      channelKey: "default",
    });

    expect(result.success).toBe(false);
    expect(result.errorMessage).toBe(
      "Telegram API error (400): Bad request",
    );
  });

  it("returns a structured failure when the response has no message_id", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response('{"ok":true,"result":{}}', { status: 200 }),
    );

    const result = await telegramAdapter.publish({
      text: "Hello",
      mediaUrls: [],
      channelKey: "default",
    });

    expect(result.success).toBe(false);
    expect(result.errorMessage).toBe(
      "Telegram API did not return a valid message ID.",
    );
  });

  it("returns a structured failure when the network request rejects", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network down"));

    const result = await telegramAdapter.publish({
      text: "Hello",
      mediaUrls: [],
      channelKey: "default",
    });

    expect(result.success).toBe(false);
    expect(result.errorMessage).toBe("Telegram request failed: network down");
  });
});
