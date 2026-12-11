// This file defines the configuration for different platforms and their associated properties, such as character limits, markdown support, and channel configurations for Discord. It also provides utility functions to check if a platform is active and to retrieve platform configurations.

import type { Platform, PostCategory } from "@/generated/prisma/enums";

// Interface representing the configuration for a specific platform
export interface PlatformConfig {
  readonly id: Platform;
  readonly label: string;
  readonly maxChars: number;
  readonly maxCharsWithMedia: number;
  readonly maxLines: number | null;
  readonly supportsMarkdown: boolean;
}

// Registry of platform configurations, defining properties for each supported platform
export const PLATFORM_REGISTRY = {
  DISCORD: {
    id: "DISCORD",
    label: "Discord",
    maxChars: 2000,
    maxCharsWithMedia: 2000,
    maxLines: null,
    supportsMarkdown: true,
  },
  TELEGRAM: {
    id: "TELEGRAM",
    label: "Telegram",
    maxChars: 4096,
    maxCharsWithMedia: 1024,
    maxLines: null,
    supportsMarkdown: true,
  },
  TWITTER: {
    id: "TWITTER",
    label: "X (Twitter)",
    maxChars: 280,
    maxCharsWithMedia: 280,
    maxLines: null,
    supportsMarkdown: false,
  },
  FACEIT: {
    id: "FACEIT",
    label: "FACEIT",
    maxChars: 340,
    maxCharsWithMedia: 340,
    maxLines: 3,
    supportsMarkdown: true,
  },
  SITE: {
    id: "SITE",
    label: "CSCL Website",
    maxChars: 2000,
    maxCharsWithMedia: 2000,
    maxLines: null,
    supportsMarkdown: true,
  },
} as const satisfies Record<Platform, PlatformConfig>;

export const ACTIVE_PLATFORMS = [
  "DISCORD",
  "TELEGRAM",
] as const satisfies readonly Platform[];

export type ActivePlatform = (typeof ACTIVE_PLATFORMS)[number];

export function isActivePlatform(
  platform: Platform,
): platform is ActivePlatform {
  return ACTIVE_PLATFORMS.some((active) => active === platform);
}

// Interface representing the configuration for a specific Discord channel
export interface DiscordChannelConfig {
  readonly key: string;
  readonly label: string;
  readonly category: PostCategory;
  readonly archived: boolean;
}

// Registry of Discord channel configurations, defining properties for each supported channel
export const DISCORD_CHANNELS = [
  {
    key: "announcements",
    label: "#announcements",
    category: "ANNOUNCEMENTS",
    archived: false,
  },
  {
    key: "league-standings",
    label: "#league-standings",
    category: "STANDINGS",
    archived: false,
  },
  {
    key: "cs2-news",
    label: "#cs2-news",
    category: "CS2_NEWS",
    archived: false,
  },
  {
    key: "esea-latest-news",
    label: "#esea-latest-news",
    category: "SPONSOR",
    archived: false,
  },
] as const satisfies readonly DiscordChannelConfig[];

export type DiscordChannelEntry = (typeof DISCORD_CHANNELS)[number];
export type DiscordChannelKey = DiscordChannelEntry["key"];

// Function to retrieve active Discord channels based on the specified post category
export function getActiveDiscordChannels(
  category?: PostCategory,
): DiscordChannelEntry[] {
  return DISCORD_CHANNELS.filter(
    (channel) =>
      !channel.archived &&
      (channel.category === category || category === undefined),
  );
}

// Function to retrieve the default Discord channel key for a given post category
export function getDefaultDiscordChannelKey(
  category: PostCategory,
): DiscordChannelKey | null {
  const activeChannels = getActiveDiscordChannels(category);
  return activeChannels.length === 1 ? (activeChannels[0]?.key ?? null) : null;
}

// Function to retrieve a Discord channel configuration by its key
export function getDiscordChannelByKey(
  key: string,
): DiscordChannelEntry | undefined {
  return DISCORD_CHANNELS.find((channel) => channel.key === key);
}

// Function to format text for a specific platform, applying platform-specific formatting rules based on the platform type and provided title
export function formatPlatformText(
  platform: Platform,
  text: string,
  title?: string | null,
): string {
  const cleanTitle = title?.trim() ?? "";
  const cleanText = text.trim();

  if (platform === "SITE" || cleanTitle.length === 0) {
    return cleanText;
  }

  switch (platform) {
    case "DISCORD":
      return cleanText.length > 0
        ? `# ${cleanTitle}\n\n${cleanText}`
        : `# ${cleanTitle}`;
    case "TELEGRAM":
      return cleanText.length > 0
        ? `**${cleanTitle}**\n\n${cleanText}`
        : `**${cleanTitle}**`;
    case "TWITTER":
      return cleanText.length > 0
        ? `${cleanTitle}\n\n${cleanText}`
        : cleanTitle;
    case "FACEIT":
      return cleanText.length > 0 ? `${cleanTitle}\n${cleanText}` : cleanTitle;
  }
}

// Function to retrieve the maximum character limit for a specific platform, taking into account whether media is included in the post
export function getPlatformMaxChars(
  platform: Platform,
  hasMedia: boolean,
): number {
  const config = PLATFORM_REGISTRY[platform];
  return hasMedia ? config.maxCharsWithMedia : config.maxChars;
}

// Interface representing the evaluation of platform limits for a given text, including character and line counts, maximum limits, and validity status
export interface PlatformLimitEvaluation {
  readonly formattedText: string;
  readonly charCount: number;
  readonly maxChars: number;
  readonly lineCount: number;
  readonly maxLines: number | null;
  readonly isOverCharLimit: boolean;
  readonly isOverLineLimit: boolean;
  readonly isValid: boolean;
}

// Helper regex rules and function to measure the character count for Telegram, accounting for inline formatting that may not contribute to visible character count
const TELEGRAM_MARKDOWN_RULES = [
  //multi line code block: ```lang\ncode\n``` -> code
  {
    pattern: /```(?:[a-zA-Z0-9_-]*[ \t]*\r?\n)?([\s\S]*?)\r?\n?```/g,
    replacement: "$1",
  },
  // single line code: `code` -> code
  { pattern: /`([^`\n]+)`/g, replacement: "$1" },
  // link: [text](https://...) -> text
  { pattern: /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, replacement: "$1" },
  // bold and strikethrough: **text**, ~~text~~ -> text
  { pattern: /\*\*([^\n*]+(?:\*[^\n*]+)*)\*\*/g, replacement: "$1" },
  { pattern: /~~([^\n~]+(?:~[^\n~]+)*)~~/g, replacement: "$1" },
  // Italic by word boundaries (doesn't break snake_case and URLs): *text*, _text_
  {
    pattern: /(^|[\s(])\*([^*\s\n](?:[^*\n]*[^*\s\n])?)\*(?=[\s).,!?:;]|$)/g,
    replacement: "$1$2",
  },
  {
    pattern: /(^|[\s(])_([^_\s\n](?:[^_\n]*[^_\s\n])?)_(?=[\s).,!?:;]|$)/g,
    replacement: "$1$2",
  },
  // Quote at the beginning of a line: > text -> text
  { pattern: /^>[ \t]?/gm, replacement: "" },
] as const;

// Function to measure the character count for a specific platform, applying platform-specific rules for counting characters based on formatting and content
function measurePlatformCharCount(
  platform: Platform,
  formattedText: string,
): number {
  switch (platform) {
    case "TELEGRAM":
      return TELEGRAM_MARKDOWN_RULES.reduce(
        (acc, rule) => acc.replace(rule.pattern, rule.replacement),
        formattedText,
      ).length;
    case "DISCORD":
    case "TWITTER":
    case "FACEIT":
    case "SITE":
      return formattedText.length;
  }
}

// Function to evaluate the character and line limits for a specific platform based on the provided text, title, and media presence
export function evaluatePlatformLimits(params: {
  platform: Platform;
  text: string;
  title?: string | null;
  hasMedia?: boolean;
}): PlatformLimitEvaluation {
  const { platform, text, title, hasMedia = false } = params;
  const config = PLATFORM_REGISTRY[platform];
  const formattedText = formatPlatformText(platform, text, title);
  const charCount = measurePlatformCharCount(platform, formattedText);
  const maxChars = getPlatformMaxChars(platform, hasMedia);
  const lineCount =
    formattedText.length === 0 ? 0 : formattedText.split(/\r?\n/).length;
  const maxLines = config.maxLines;

  const isOverCharLimit = charCount > maxChars;
  const isOverLineLimit = maxLines !== null && lineCount > maxLines;

  return {
    formattedText,
    charCount,
    maxChars,
    lineCount,
    maxLines,
    isOverCharLimit,
    isOverLineLimit,
    isValid: !isOverCharLimit && !isOverLineLimit,
  };
}
