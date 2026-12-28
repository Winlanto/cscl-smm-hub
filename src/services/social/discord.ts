import { env } from "@/config/env";
import { z } from "zod";

import {
  evaluatePlatformLimits,
  getDiscordChannelByKey,
  PLATFORM_REGISTRY,
} from "@/config/platforms";
import type {
  PublishPayload,
  PublishResult,
  SocialPlatformAdapter,
} from "./types";

const discordMessageSchema = z.object({
  id: z.string().min(1),
});

const discordErrorSchema = z.object({
  message: z.string().min(1),
});

// Function to resolve the Discord webhook URL based on the provided channel key. It checks if the channel key is valid and not archived, returning the appropriate webhook URL or an error message.
function resolveDiscordWebhookUrl(
  channelKey: string,
): { ok: true; url: URL } | { ok: false; error: string } {
  if (channelKey !== "default") {
    const channel = getDiscordChannelByKey(channelKey);
    if (!channel) {
      return {
        ok: false,
        error: `Unknown Discord channel key: "${channelKey}".`,
      };
    }
    if (channel.archived) {
      return {
        ok: false,
        error: `Discord channel "${channel.label}" is archived.`,
      };
    }
  }
  const rawWebhookUrl =
    channelKey !== "default"
      ? (env.DISCORD_WEBHOOKS?.[channelKey] ?? env.DISCORD_WEBHOOK_URL)
      : env.DISCORD_WEBHOOK_URL;
  try {
    return { ok: true, url: new URL(rawWebhookUrl) };
  } catch {
    return {
      ok: false,
      error: `Invalid Discord webhook URL.`,
    };
  }
}

// Function to build the full Discord message URL for editing or deleting a message. It appends the message ID to the webhook URL's pathname, ensuring proper encoding and formatting.
function buildDiscordMessageUrl(
  webhookUrl: URL,
  externalId: string,
): string | null {
  try {
    webhookUrl.pathname = `${webhookUrl.pathname.replace(/\/$/, "")}/messages/${encodeURIComponent(externalId)}`;
    return webhookUrl.toString();
  } catch {
    return null;
  }
}

// Helper function to send a message to Discord using the provided webhook URL, HTTP method, and request body. It handles the response from the Discord API, including error handling and parsing the response for success or failure.
async function sendDiscordMessage(
  url: string,
  method: "POST" | "PATCH",
  body: {
    content?: string | null;
    embeds?: Array<{ image: { url: string } }>;
  },
): Promise<PublishResult> {
  try {
    const response = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });

    // Process the response from the Discord API
    const rawText = await response.text();
    let rawResponse: unknown;
    if (rawText.length > 0) {
      try {
        rawResponse = JSON.parse(rawText);
      } catch {
        rawResponse = { status: response.status, body: rawText };
      }
    }
    // If the response is not OK, attempt to parse the error message from the Discord API and return it in the PublishResult
    if (!response.ok) {
      const parsedError = discordErrorSchema.safeParse(rawResponse);
      const detail = parsedError.success
        ? parsedError.data.message
        : `HTTP ${response.status}`;
      return {
        success: false,
        rawResponse,
        errorMessage: `Discord API error (${response.status}): ${detail}`,
      };
    }

    // If the response is OK, attempt to parse the message ID from the Discord API response and return it in the PublishResult
    const parsedMessage = discordMessageSchema.safeParse(rawResponse);
    if (!parsedMessage.success) {
      return {
        success: false,
        rawResponse,
        errorMessage: "Discord API did not return a valid message ID.",
      };
    }
    return {
      success: true,
      externalId: parsedMessage.data.id,
      rawResponse,
    };
  } catch (error) {
    // If there is a network error, return an error in the PublishResult
    const message =
      error instanceof Error ? error.message : "Unknown network error";
    return {
      success: false,
      errorMessage: `Discord request failed: ${message}`,
    };
  }
}

// DiscordAdapter implements the SocialPlatformAdapter interface for the Discord platform. It provides methods to publish, edit, and delete posts on Discord using webhooks.
export const discordAdapter: SocialPlatformAdapter = {
  platform: "DISCORD",
  editStrategy: PLATFORM_REGISTRY.DISCORD.editStrategy,
  // The publish method sends a post to Discord using the resolved webhook URL. It evaluates the content against Discord's character limits and returns a result indicating success or failure, along with any relevant error messages.
  async publish(payload: PublishPayload): Promise<PublishResult> {
    const webhook = resolveDiscordWebhookUrl(payload.channelKey);
    if (!webhook.ok) {
      return { success: false, errorMessage: webhook.error };
    }
    // Evaluate the text and title against Discord's character limits and formatting rules
    const evaluation = evaluatePlatformLimits({
      platform: "DISCORD",
      text: payload.text,
      title: payload.title,
      hasMedia: payload.mediaUrls.length > 0,
    });
    // Check if the post has any content (text or media) and if it adheres to Discord's character limits
    if (
      evaluation.formattedText.length === 0 &&
      payload.mediaUrls.length === 0
    ) {
      return {
        success: false,
        errorMessage: "Discord post must contain text or a banner image.",
      };
    }
    // Check if the post exceeds Discord's character limits and return an error if it does
    if (!evaluation.isValid) {
      return {
        success: false,
        errorMessage: `Discord character limit exceeded (${evaluation.charCount}/${evaluation.maxChars}).`,
      };
    }

    webhook.url.searchParams.set("wait", "true");

    // Prepare the request body for the Discord webhook, including content and embeds for media URLs
    const body: {
      content?: string;
      embeds?: Array<{ image: { url: string } }>;
    } = {};

    // If the formatted text is not empty, include it in the request body as the content of the Discord message, and if there are media URLs, include them as embeds in the request body.
    if (evaluation.formattedText.length > 0) {
      body.content = evaluation.formattedText;
    }
    if (payload.mediaUrls.length > 0) {
      body.embeds = payload.mediaUrls
        .slice(0, 10)
        .map((url) => ({ image: { url } }));
    }
    return sendDiscordMessage(webhook.url.toString(), "POST", body);
  },

  // The edit method allows editing an existing post on Discord using the resolved webhook URL and the external message ID. It evaluates the content against Discord's character limits and returns a result indicating success or failure, along with any relevant error messages.
  async edit(
    externalId: string,
    payload: PublishPayload,
  ): Promise<PublishResult> {
    const trimmedId = externalId.trim();
    if (trimmedId.length === 0) {
      return { success: false, errorMessage: "External ID is empty." };
    }
    const webhook = resolveDiscordWebhookUrl(payload.channelKey);
    if (!webhook.ok) {
      return { success: false, errorMessage: webhook.error };
    }
    const evaluation = evaluatePlatformLimits({
      platform: "DISCORD",
      text: payload.text,
      title: payload.title,
      hasMedia: payload.mediaUrls.length > 0,
    });
    if (
      evaluation.formattedText.length === 0 &&
      payload.mediaUrls.length === 0
    ) {
      return {
        success: false,
        errorMessage: "Discord post must contain text or a banner image.",
      };
    }
    if (!evaluation.isValid) {
      return {
        success: false,
        errorMessage: `Discord character limit exceeded (${evaluation.charCount}/${evaluation.maxChars}).`,
      };
    }

    const messageUrl = buildDiscordMessageUrl(webhook.url, trimmedId);
    if (messageUrl === null) {
      return { success: false, errorMessage: "Invalid Discord message ID." };
    }

    return sendDiscordMessage(messageUrl, "PATCH", {
      content:
        evaluation.formattedText.length > 0 ? evaluation.formattedText : null,
      embeds: payload.mediaUrls.slice(0, 10).map((url) => ({ image: { url } })),
    });
  },

  // The delete method removes a post from Discord using the resolved webhook URL and the external message ID. It returns a boolean indicating whether the deletion was successful.
  async delete(externalId: string, channelKey?: string): Promise<boolean> {
    const trimmedId = externalId.trim();
    if (trimmedId.length === 0) return false;
    const webhook = resolveDiscordWebhookUrl(channelKey ?? "default");
    if (!webhook.ok) return false;
    const messageUrl = buildDiscordMessageUrl(webhook.url, trimmedId);
    if (messageUrl === null) return false;

    try {
      const response = await fetch(messageUrl, {
        method: "DELETE",
        signal: AbortSignal.timeout(10000),
      });
      return response.ok || response.status === 404;
    } catch {
      return false;
    }
  },
};
