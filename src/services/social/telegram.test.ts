import { afterEach, describe, expect, it, vi } from "vitest";
import { evaluatePlatformLimits } from "@/config/platforms";
import { formatTelegramHtml, telegramAdapter } from "./telegram";
import type { PublishPayload, PublishResult } from "./types";

vi.mock("@/config/env", () => ({
  env: {
    TELEGRAM_BOT_TOKEN: "test-token",
    TELEGRAM_CHAT_ID: "test-chat",
  },
}));

function createTelegramPayload(
  overrides: Partial<PublishPayload> = {},
): PublishPayload {
  return {
    title: "Title",
    text: "",
    mediaUrls: [],
    channelKey: "default",
    ...overrides,
  };
}

function editTelegram(
  externalId: string,
  payload: PublishPayload,
): Promise<PublishResult> {
  const edit = telegramAdapter.edit;
  if (!edit) {
    throw new Error("Telegram adapter does not support edit.");
  }
  return edit(externalId, payload);
}

function deleteTelegram(externalId: string): Promise<boolean> {
  const remove = telegramAdapter.delete;
  if (!remove) {
    throw new Error("Telegram adapter does not support delete.");
  }
  return remove(externalId);
}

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
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout");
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
        signal: expect.any(AbortSignal),
      }),
    );
    expect(timeoutSpy).toHaveBeenCalledWith(10000);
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

  it.each([
    { name: "zero", messageId: 0 },
    { name: "negative", messageId: -1 },
    {
      name: "unsafe integer",
      messageId: Number.MAX_SAFE_INTEGER + 1,
    },
  ])(
    "returns a structured failure for a $name message_id",
    async ({ messageId }) => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(
          JSON.stringify({ ok: true, result: { message_id: messageId } }),
          { status: 200 },
        ),
      );

      const result = await telegramAdapter.publish({
        text: "Hello",
        mediaUrls: [],
        channelKey: "default",
      });

      expect(result).toMatchObject({
        success: false,
        errorMessage: "Telegram API did not return a valid message ID.",
      });
    },
  );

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

describe("telegramAdapter.edit", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("edits a text-only message with a numeric message ID and HTML text", async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout");
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response('{"ok":true,"result":{"message_id":123}}', {
          status: 200,
        }),
      );

    const result = await editTelegram("123", createTelegramPayload());

    expect(result).toMatchObject({ success: true, externalId: "123" });
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://api.telegram.org/bottest-token/editMessageText",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          chat_id: "test-chat",
          message_id: 123,
          text: "<b>Title</b>",
          parse_mode: "HTML",
        }),
        signal: expect.any(AbortSignal),
      }),
    );
    expect(timeoutSpy).toHaveBeenCalledWith(10000);
  });

  it("edits a banner caption and omits parse_mode when clearing it", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(() =>
        Promise.resolve(
          new Response('{"ok":true,"result":{"message_id":123}}', {
            status: 200,
          }),
        ),
      );
    const mediaUrls = ["https://cdn.example.com/images/1.png"];

    const result = await editTelegram(
      "123",
      createTelegramPayload({ mediaUrls }),
    );

    expect(result).toMatchObject({ success: true, externalId: "123" });
    expect(fetchSpy).toHaveBeenLastCalledWith(
      "https://api.telegram.org/bottest-token/editMessageCaption",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          chat_id: "test-chat",
          message_id: 123,
          caption: "<b>Title</b>",
          parse_mode: "HTML",
        }),
      }),
    );

    const clearedResult = await editTelegram(
      "123",
      createTelegramPayload({
        title: " ",
        text: " ",
        mediaUrls,
      }),
    );

    expect(clearedResult).toMatchObject({ success: true, externalId: "123" });
    expect(fetchSpy).toHaveBeenLastCalledWith(
      "https://api.telegram.org/bottest-token/editMessageCaption",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          chat_id: "test-chat",
          message_id: 123,
          caption: "",
        }),
      }),
    );
    expect(fetchSpy.mock.calls[1]?.[1]?.body).not.toContain("parse_mode");
  });

  it("treats a message-is-not-modified error as an idempotent success", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        '{"ok":false,"description":"Bad Request: message is not modified"}',
        { status: 400 },
      ),
    );

    const result = await editTelegram("456", createTelegramPayload());

    expect(result).toMatchObject({ success: true, externalId: "456" });
  });

  it.each([
    { name: "blank", externalId: "" },
    { name: "zero", externalId: "0" },
    { name: "negative", externalId: "-5" },
    { name: "non-numeric", externalId: "abc" },
    { name: "unsafe integer", externalId: "9007199254740992" },
  ])("rejects a $name external ID before calling fetch", async ({
    externalId,
  }) => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const result = await editTelegram(externalId, createTelegramPayload());

    expect(result.success).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each([
    {
      name: "empty text without media",
      payload: createTelegramPayload({ title: " ", text: " \n " }),
    },
    {
      name: "text exceeding the text-only limit",
      payload: createTelegramPayload({ title: "", text: "x".repeat(4097) }),
    },
    {
      name: "text exceeding the media limit",
      payload: createTelegramPayload({
        title: "",
        text: "x".repeat(1025),
        mediaUrls: ["https://cdn.example.com/images/1.png"],
      }),
    },
  ])("rejects $name before calling fetch", async ({ payload }) => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const result = await editTelegram("123", payload);

    expect(result.success).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each([
    {
      status: 400,
      body: '{"ok":false,"description":"Bad Request: message cannot be edited"}',
      errorMessage:
        "Telegram API error (400): Bad Request: message cannot be edited",
    },
    {
      status: 500,
      body: '{"ok":false,"description":"Internal Server Error"}',
      errorMessage: "Telegram API error (500): Internal Server Error",
    },
  ])(
    "returns a structured failure on HTTP $status without throwing",
    async ({ status, body, errorMessage }) => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(body, { status }),
      );

      const result = await editTelegram("123", createTelegramPayload());

      expect(result).toMatchObject({ success: false, errorMessage });
    },
  );

  it("returns a structured failure on network error without throwing", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));

    const result = await editTelegram("123", createTelegramPayload());

    expect(result).toMatchObject({
      success: false,
      errorMessage: "Telegram request failed: offline",
    });
  });
});

describe("telegramAdapter.delete", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("deletes a message with a numeric message ID", async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout");
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response('{"ok":true,"result":true}', { status: 200 }),
      );

    const result = await deleteTelegram("789");

    expect(result).toBe(true);
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://api.telegram.org/bottest-token/deleteMessage",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ chat_id: "test-chat", message_id: 789 }),
        signal: expect.any(AbortSignal),
      }),
    );
    expect(timeoutSpy).toHaveBeenCalledWith(10000);
  });

  it("treats 404 and message-not-found errors as idempotent success", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(
        new Response(
          '{"ok":false,"description":"Bad Request: message to delete not found"}',
          { status: 400 },
        ),
      );

    const notFoundResult = await deleteTelegram("789");
    const badRequestResult = await deleteTelegram("789");

    expect(notFoundResult).toBe(true);
    expect(badRequestResult).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("treats MESSAGE_ID_INVALID as already deleted without probing", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(
          '{"ok":false,"description":"Bad Request: MESSAGE_ID_INVALID"}',
          { status: 400 },
        ),
      );

    const result = await deleteTelegram("789");

    expect(result).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  describe("when Telegram reports that the message can't be deleted", () => {
    const cannotDelete = () =>
      new Response(
        '{"ok":false,"description":"Bad Request: message can\'t be deleted"}',
        { status: 400 },
      );

    it.each([
      {
        name: "message to edit not found",
        status: 400,
        body: '{"ok":false,"description":"Bad Request: message to edit not found"}',
        expected: true,
      },
      {
        name: "MESSAGE_ID_INVALID",
        status: 400,
        body: '{"ok":false,"description":"Bad Request: MESSAGE_ID_INVALID"}',
        expected: true,
      },
      { name: "HTTP 404", status: 404, body: null, expected: true },
      {
        name: "message is not modified (still live)",
        status: 400,
        body: '{"ok":false,"description":"Bad Request: message is not modified"}',
        expected: false,
      },
      {
        name: "HTTP 200 (still live)",
        status: 200,
        body: '{"ok":true,"result":{"message_id":789}}',
        expected: false,
      },
      {
        name: "a non-JSON HTTP 400",
        status: 400,
        body: "Bad Request",
        expected: false,
      },
    ])(
      "returns $expected when the probe responds with $name",
      async ({ status, body, expected }) => {
        const timeoutSpy = vi.spyOn(AbortSignal, "timeout");
        const fetchSpy = vi
          .spyOn(globalThis, "fetch")
          .mockResolvedValueOnce(cannotDelete())
          .mockResolvedValueOnce(new Response(body, { status }));

        const result = await deleteTelegram("789");

        expect(result).toBe(expected);
        expect(fetchSpy).toHaveBeenCalledTimes(2);
        expect(fetchSpy).toHaveBeenLastCalledWith(
          "https://api.telegram.org/bottest-token/editMessageReplyMarkup",
          expect.objectContaining({
            method: "POST",
            body: JSON.stringify({ chat_id: "test-chat", message_id: 789 }),
            signal: expect.any(AbortSignal),
          }),
        );
        expect(timeoutSpy).toHaveBeenCalledTimes(2);
        expect(timeoutSpy).toHaveBeenLastCalledWith(10000);
      },
    );

    it("returns false when the probe fails on the network", async () => {
      const fetchSpy = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(cannotDelete())
        .mockRejectedValueOnce(new Error("offline"));

      const result = await deleteTelegram("789");

      expect(result).toBe(false);
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });
  });

  it("returns false when the API confirms the message was not deleted", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response('{"ok":true,"result":false}', { status: 200 }),
    );

    const result = await deleteTelegram("789");

    expect(result).toBe(false);
  });

  it.each([
    {
      status: 400,
      body: '{"ok":false,"description":"Bad Request: chat not found"}',
    },
    {
      status: 500,
      body: '{"ok":false,"description":"Internal Server Error"}',
    },
  ])("returns false on HTTP $status errors other than message-not-found", async ({
    status,
    body,
  }) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(body, { status }),
    );

    const result = await deleteTelegram("789");

    expect(result).toBe(false);
  });

  it("returns false on network failure", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));

    const result = await deleteTelegram("789");

    expect(result).toBe(false);
  });

  it.each([
    { name: "blank", externalId: "" },
    { name: "zero", externalId: "0" },
    { name: "negative", externalId: "-5" },
    { name: "non-numeric", externalId: "abc" },
    { name: "unsafe integer", externalId: "9007199254740992" },
  ])("returns false for a $name external ID without calling fetch", async ({
    externalId,
  }) => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const result = await deleteTelegram(externalId);

    expect(result).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
