import { env } from "@/config/env";
import { z } from "zod";

import { evaluatePlatformLimits, PLATFORM_REGISTRY } from "@/config/platforms";
import type {
  PublishPayload,
  PublishResult,
  SocialPlatformAdapter,
} from "./types";

const telegramMessageSchema = z.object({
  ok: z.literal(true),
  result: z.object({
    message_id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  }),
});

const telegramErrorSchema = z.object({
  description: z.string().min(1),
});

const telegramDeleteSchema = z.object({
  ok: z.literal(true),
  result: z.literal(true),
});

function parseTelegramMessageId(externalId: string): number | null {
  const trimmed = externalId.trim();
  if (!/^[1-9]\d*$/.test(trimmed)) return null;
  const id = Number(trimmed);
  return Number.isSafeInteger(id) ? id : null;
}

// Telegram refuses to delete messages older than 48h even when an admin already removed them manually.
// A no-op markup edit tells the two cases apart: only an explicit "not found" proves the message is gone.
async function isTelegramMessageGone(messageId: number): Promise<boolean> {
  try {
    const response = await fetch(
      `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/editMessageReplyMarkup`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: env.TELEGRAM_CHAT_ID,
          message_id: messageId,
        }),
        signal: AbortSignal.timeout(10000),
      },
    );
    if (response.status === 404) return true;
    const rawResponse: unknown = await response.json().catch(() => null);
    const description =
      telegramErrorSchema.safeParse(rawResponse).data?.description;
    return (
      response.status === 400 &&
      description !== undefined &&
      /message to edit not found|MESSAGE_ID_INVALID/i.test(description)
    );
  } catch {
    return false;
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function applyInlineStyles(escapedText: string): string {
  return escapedText
    .replace(/\*\*([^\n*]+(?:\*[^\n*]+)*)\*\*/g, "<b>$1</b>")
    .replace(/~~([^\n~]+(?:~[^\n~]+)*)~~/g, "<s>$1</s>")
    .replace(
      /(^|[\s(>])\*([^*\s\n](?:[^*\n]*[^*\s\n])?)\*(?=[\s).,!?:;<]|$)/g,
      "$1<i>$2</i>",
    )
    .replace(
      /(^|[\s(>])_([^_\s\n](?:[^_\n]*[^_\s\n])?)_(?=[\s).,!?:;<]|$)/g,
      "$1<i>$2</i>",
    );
}

export function formatTelegramHtml(markdown: string): string {
  const tokens: string[] = [];
  const stash = (html: string): string => {
    tokens.push(html);
    return `\uE000TG${tokens.length - 1}\uE001`;
  };

  const tokenized = markdown
    .replace(
      /```(?:[a-zA-Z0-9_-]*[ \t]*\r?\n)?([\s\S]*?)\r?\n?```/g,
      (_m, code: string) => stash(`<pre>${escapeHtml(code)}</pre>`),
    )
    .replace(/`([^`\n]+)`/g, (_m, code: string) =>
      stash(`<code>${escapeHtml(code)}</code>`),
    )
    .replace(
      /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g,
      (_m, label: string, url: string) =>
        stash(
          `<a href="${escapeHtml(url).replace(/"/g, "&quot;")}">${applyInlineStyles(escapeHtml(label))}</a>`,
        ),
    );

  const quoted = escapeHtml(tokenized).replace(
    /^&gt;[ \t]?.*(?:\r?\n&gt;[ \t]?.*)*/gm,
    (block) => `<blockquote>${block.replace(/^&gt;[ \t]?/gm, "")}</blockquote>`,
  );

  return applyInlineStyles(quoted).replace(
    /\uE000TG(\d+)\uE001/g,
    (full, index: string) => tokens[Number(index)] ?? full,
  );
}

function buildTelegramRequest(
  payload: PublishPayload,
  messageId?: number,
):
  | { ok: true; url: string; body: Record<string, string | number> }
  | { ok: false; error: string } {
  const bannerUrl = payload.mediaUrls[0];
  const evaluation = evaluatePlatformLimits({
    platform: "TELEGRAM",
    text: payload.text,
    title: payload.title,
    hasMedia: bannerUrl !== undefined,
  });

  if (evaluation.formattedText.length === 0 && bannerUrl === undefined) {
    return {
      ok: false,
      error: "Telegram post must contain text or a banner image.",
    };
  }
  if (!evaluation.isValid) {
    return {
      ok: false,
      error: `Telegram character limit exceeded (${evaluation.charCount}/${evaluation.maxChars}).`,
    };
  }

  const html = formatTelegramHtml(evaluation.formattedText);
  const baseUrl = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}`;

  if (messageId !== undefined) {
    if (bannerUrl !== undefined) {
      return {
        ok: true,
        url: `${baseUrl}/editMessageCaption`,
        body: {
          chat_id: env.TELEGRAM_CHAT_ID,
          message_id: messageId,
          caption: html,
          ...(html.length > 0 ? { parse_mode: "HTML" } : {}),
        },
      };
    }
    return {
      ok: true,
      url: `${baseUrl}/editMessageText`,
      body: {
        chat_id: env.TELEGRAM_CHAT_ID,
        message_id: messageId,
        text: html,
        parse_mode: "HTML",
      },
    };
  }

  if (bannerUrl !== undefined) {
    return {
      ok: true,
      url: `${baseUrl}/sendPhoto`,
      body: {
        chat_id: env.TELEGRAM_CHAT_ID,
        photo: bannerUrl,
        ...(html.length > 0 ? { caption: html, parse_mode: "HTML" } : {}),
      },
    };
  }

  return {
    ok: true,
    url: `${baseUrl}/sendMessage`,
    body: { chat_id: env.TELEGRAM_CHAT_ID, text: html, parse_mode: "HTML" },
  };
}

function parseTelegramResponse(
  response: Response,
  rawResponse: unknown,
  existingExternalId?: string,
): PublishResult {
  if (!response.ok) {
    const parsedError = telegramErrorSchema.safeParse(rawResponse);
    if (
      existingExternalId !== undefined &&
      response.status === 400 &&
      parsedError.success &&
      /message is not modified/i.test(parsedError.data.description)
    ) {
      return { success: true, externalId: existingExternalId, rawResponse };
    }
    const detail = parsedError.success
      ? parsedError.data.description
      : `HTTP ${response.status}`;
    return {
      success: false,
      rawResponse,
      errorMessage: `Telegram API error (${response.status}): ${detail}`,
    };
  }

  const parsedMessage = telegramMessageSchema.safeParse(rawResponse);

  if (!parsedMessage.success) {
    return {
      success: false,
      rawResponse,
      errorMessage: "Telegram API did not return a valid message ID.",
    };
  }

  return {
    success: true,
    externalId: String(parsedMessage.data.result.message_id),
    rawResponse,
  };
}

// Helper function to send a request to the Telegram API. It handles the response, including error handling and parsing the response for success or failure. It also supports editing an existing message if an external message ID is provided.
async function sendTelegramRequest(
  url: string,
  body: Record<string, string | number>,
  existingExternalId?: string,
): Promise<PublishResult> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });

    const rawText = await response.text();
    let rawResponse: unknown;
    if (rawText.length > 0) {
      try {
        rawResponse = JSON.parse(rawText);
      } catch {
        rawResponse = { status: response.status, body: rawText };
      }
    }

    return parseTelegramResponse(response, rawResponse, existingExternalId);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown network error";
    return {
      success: false,
      errorMessage: `Telegram request failed: ${message}`,
    };
  }
}

export const telegramAdapter: SocialPlatformAdapter = {
  platform: "TELEGRAM",
  editStrategy: PLATFORM_REGISTRY.TELEGRAM.editStrategy,
  async publish(payload: PublishPayload): Promise<PublishResult> {
    const request = buildTelegramRequest(payload);
    if (!request.ok) {
      return { success: false, errorMessage: request.error };
    }
    return await sendTelegramRequest(request.url, request.body);
  },

  // The edit method allows editing an existing post on Telegram using the external message ID. It returns a result indicating success or failure.
  async edit(
    externalId: string,
    payload: PublishPayload,
  ): Promise<PublishResult> {
    const messageId = parseTelegramMessageId(externalId);
    if (messageId === null) {
      return { success: false, errorMessage: "Invalid Telegram message ID." };
    }
    const request = buildTelegramRequest(payload, messageId);
    if (!request.ok) {
      return { success: false, errorMessage: request.error };
    }
    return sendTelegramRequest(request.url, request.body, String(messageId));
  },

  // The delete method allows deleting an existing post on Telegram using the external message ID. It returns a result indicating success or failure.
  async delete(externalId: string): Promise<boolean> {
    const messageId = parseTelegramMessageId(externalId);
    if (messageId === null) return false;

    try {
      const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/deleteMessage`;
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: env.TELEGRAM_CHAT_ID,
          message_id: messageId,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (response.status === 404) return true;
      const rawResponse: unknown = await response.json().catch(() => null);
      if (
        response.ok &&
        telegramDeleteSchema.safeParse(rawResponse).success
      ) {
        return true;
      }
      const description =
        telegramErrorSchema.safeParse(rawResponse).data?.description;
      if (response.status === 400 && description !== undefined) {
        if (
          /message to delete not found|MESSAGE_ID_INVALID/i.test(description)
        ) {
          return true;
        }
        if (/message can't be deleted/i.test(description)) {
          return await isTelegramMessageGone(messageId);
        }
      }
      return false;
    } catch {
      return false;
    }
  },
};
