import { env } from "@/config/env";
import { z } from "zod";

import {
  evaluatePlatformLimits,
  getDiscordChannelByKey,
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
): { ok: true; url: string } | { ok: false; error: string } {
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
  return { ok: true, url: env.DISCORD_WEBHOOK_URL };
}

// DiscordAdapter implements the SocialPlatformAdapter interface for the Discord platform. It provides methods to publish, edit, and delete posts on Discord using webhooks.
export const discordAdapter: SocialPlatformAdapter = {
  platform: "DISCORD",
  editStrategy: "NATIVE_EDIT",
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
    const requestUrl = new URL(webhook.url);
    requestUrl.searchParams.set("wait", "true");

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

    try {
      const response = await fetch(requestUrl.toString(), {
        method: "POST",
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
  },
};
