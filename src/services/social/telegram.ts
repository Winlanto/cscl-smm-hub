import { env } from "@/config/env";
import { z } from "zod";

import { evaluatePlatformLimits } from "@/config/platforms";
import type {
  PublishPayload,
  PublishResult,
  SocialPlatformAdapter,
} from "./types";

const telegramMessageSchema = z.object({
  ok: z.literal(true),
  result: z.object({
    message_id: z.number().int(),
  }),
});

const telegramErrorSchema = z.object({
  description: z.string().min(1),
});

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
):
  | { ok: true; url: string; body: Record<string, string> }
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
): PublishResult {
  if (!response.ok) {
    const parsedError = telegramErrorSchema.safeParse(rawResponse);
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

export const telegramAdapter: SocialPlatformAdapter = {
  platform: "TELEGRAM",
  editStrategy: "NATIVE_EDIT",
  async publish(payload: PublishPayload): Promise<PublishResult> {
    const request = buildTelegramRequest(payload);
    if (!request.ok) {
      return { success: false, errorMessage: request.error };
    }

    try {
      const response = await fetch(request.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request.body),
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

      return parseTelegramResponse(response, rawResponse);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown network error";
      return {
        success: false,
        errorMessage: `Telegram request failed: ${message}`,
      };
    }
  },
};
