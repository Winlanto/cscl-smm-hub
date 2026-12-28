// This file defines the configuration for different platforms and their associated properties, such as character limits, markdown support, and channel configurations for Discord. It also provides utility functions to check if a platform is active and to retrieve platform configurations.

import type { Platform, PostCategory } from "@/generated/prisma/enums";
import type { EditStrategy } from "@/services/social/types";

// Interface representing the configuration for a specific platform
export interface PlatformConfig {
  readonly id: Platform;
  readonly label: string;
  readonly maxChars: number;
  readonly maxCharsWithMedia: number;
  readonly maxLines: number | null;
  readonly supportsMarkdown: boolean;
  readonly editStrategy: EditStrategy;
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
    editStrategy: "NATIVE_EDIT",
  },
  TELEGRAM: {
    id: "TELEGRAM",
    label: "Telegram",
    maxChars: 4096,
    maxCharsWithMedia: 1024,
    maxLines: null,
    supportsMarkdown: true,
    editStrategy: "NATIVE_EDIT",
  },
  TWITTER: {
    id: "TWITTER",
    label: "X (Twitter)",
    maxChars: 280,
    maxCharsWithMedia: 280,
    maxLines: null,
    supportsMarkdown: false,
    // Tweets are not edited through the API, so an edit deletes and reposts
    editStrategy: "REPLACE_ON_EDIT",
  },
  FACEIT: {
    id: "FACEIT",
    label: "FACEIT",
    maxChars: 340,
    maxCharsWithMedia: 340,
    maxLines: 3,
    supportsMarkdown: true,
    editStrategy: "REPLACE_ON_EDIT",
  },
  SITE: {
    id: "SITE",
    label: "CSCL Website",
    maxChars: 2000,
    maxCharsWithMedia: 2000,
    maxLines: null,
    supportsMarkdown: true,
    editStrategy: "NATIVE_EDIT",
  },
} as const satisfies Record<Platform, PlatformConfig>;

export const ACTIVE_PLATFORMS = [
  "DISCORD",
  "TELEGRAM",
  "SITE",
  "TWITTER",
] as const satisfies readonly Platform[];

export type ActivePlatform = (typeof ACTIVE_PLATFORMS)[number];

export function isActivePlatform(
  platform: Platform,
): platform is ActivePlatform {
  return ACTIVE_PLATFORMS.some((active) => active === platform);
}

// Function to retrieve how a published post is edited on a platform: in place (NATIVE_EDIT) or by deleting and reposting (REPLACE_ON_EDIT)
export function getEditStrategy(platform: Platform): EditStrategy {
  return PLATFORM_REGISTRY[platform].editStrategy;
}

// Interface representing the configuration for a specific Discord category
export interface PostCategoryConfig {
  readonly key: PostCategory;
  readonly label: string;
  readonly archived: boolean;
}

// Registry of Discord category configurations, defining properties for each supported category
export const POST_CATEGORY_REGISTRY = {
  ANNOUNCEMENTS: {
    key: "ANNOUNCEMENTS",
    label: "Announcements",
    archived: false,
  },
  STANDINGS: {
    key: "STANDINGS",
    label: "Standings",
    archived: false,
  },
  CS2_NEWS: {
    key: "CS2_NEWS",
    label: "CS2 News",
    archived: false,
  },
} as const satisfies Record<PostCategory, PostCategoryConfig>;

export const POST_CATEGORIES = [
  POST_CATEGORY_REGISTRY.ANNOUNCEMENTS,
  POST_CATEGORY_REGISTRY.STANDINGS,
  POST_CATEGORY_REGISTRY.CS2_NEWS,
] as const satisfies readonly PostCategoryConfig[];

// Function to check if a specific Discord category is active (not archived)
export function isActivePostCategory(category: PostCategory): boolean {
  return !POST_CATEGORIES.some((c) => c.key === category && c.archived);
}

// Interface representing the configuration for a specific Discord channel
export interface DiscordChannelConfig {
  readonly key: string;
  readonly label: string;
  readonly category: PostCategory;
  readonly archived: boolean;
  readonly isSponsored: boolean;
}

// Registry of Discord channel configurations, defining properties for each supported channel
export const DISCORD_CHANNELS = [
  // Main channels
  {
    key: "announcements",
    label: "#announcements",
    category: "ANNOUNCEMENTS",
    archived: false,
    isSponsored: false,
  },
  {
    key: "cs2-news",
    label: "#cs2-news",
    category: "CS2_NEWS",
    archived: false,
    isSponsored: false,
  },
  // Partner channels
  {
    key: "esea-latest-news",
    label: "#esea-latest-news",
    category: "ANNOUNCEMENTS",
    archived: false,
    isSponsored: true,
  },
  //archived channels
  {
    key: "league-standings",
    label: "#league-standings",
    category: "STANDINGS",
    archived: true,
    isSponsored: false,
  },
] as const satisfies readonly DiscordChannelConfig[];

export type DiscordChannelEntry = (typeof DISCORD_CHANNELS)[number];
export type DiscordChannelKey = DiscordChannelEntry["key"];

export const FALLBACK_DISCORD_CHANNEL_KEY: DiscordChannelKey = "announcements";

// all active channels for a given category, or all active channels if no category is specified
export function getActiveDiscordChannels(
  category?: PostCategory,
): DiscordChannelEntry[] {
  return DISCORD_CHANNELS.filter(
    (channel) =>
      !channel.archived &&
      (channel.category === category || category === undefined),
  );
}

// Function to retrieve the default Discord channel key for a specific category, returning a fallback key if no active channel is found
export function getDefaultDiscordChannelKey(
  category: PostCategory,
): DiscordChannelKey {
  const nativeActiveChannel = DISCORD_CHANNELS.find(
    (channel) =>
      !channel.archived &&
      !channel.isSponsored &&
      channel.category === category,
  );
  return nativeActiveChannel?.key ?? FALLBACK_DISCORD_CHANNEL_KEY;
}

// Function to retrieve a Discord channel by its key
export function getDiscordChannelByKey(
  key: string,
): DiscordChannelEntry | undefined {
  return DISCORD_CHANNELS.find((channel) => channel.key === key);
}

// Function to check if a specific Discord channel key corresponds to an active (not archived) channel
export function isActiveDiscordChannelKey(
  key: string,
): key is DiscordChannelKey {
  const channel = getDiscordChannelByKey(key);
  return channel !== undefined && !channel.archived;
}

// Function to format text for a specific platform, applying platform-specific formatting rules based on the platform type and provided title
export function formatPlatformText(
  platform: Platform,
  text: string,
  title?: string | null,
): string {
  const cleanTitle = title?.trim() ?? "";
  const cleanText = text.trim();

  // X collapses runs of blank lines, so they are removed before counting and publishing
  if (platform === "TWITTER") {
    return [cleanTitle, cleanText]
      .filter((part) => part.length > 0)
      .join("\n\n")
      .replace(/\r\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n");
  }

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

// The article body is sent as HTML, so SITE counts the visible text without the Markdown syntax
const SITE_MARKDOWN_RULES = [
  // [label](<https://...>) -> label, <https://...> -> https://...
  { pattern: /\[([^\]\n]+)\]\(<https?:\/\/[^<>\s]+>\)/g, replacement: "$1" },
  { pattern: /<(https?:\/\/[^<>\s]+)>/g, replacement: "$1" },
  // horizontal rule, heading and list markers
  { pattern: /^ {0,3}(?:-{3,}|\*{3,}|_{3,})[ \t]*$/gm, replacement: "" },
  { pattern: /^ {0,3}#+[ \t]+/gm, replacement: "" },
  { pattern: /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/gm, replacement: "" },
  ...TELEGRAM_MARKDOWN_RULES,
] as const;

function stripMarkdown(
  rules: ReadonlyArray<{ pattern: RegExp; replacement: string }>,
  text: string,
): string {
  return rules.reduce(
    (acc, rule) => acc.replace(rule.pattern, rule.replacement),
    text,
  );
}

// X shortens every link with t.co, so a URL of any length counts as 23 characters
const X_URL_LENGTH = 23;

function countXCharacters(text: string): number {
  return text.replace(/https?:\/\/\S+/g, (match) => {
    const trailing = /[.,!?:;)]+$/.exec(match)?.[0] ?? "";
    return "x".repeat(X_URL_LENGTH) + trailing;
  }).length;
}

// Function to measure the character count for a specific platform, applying platform-specific rules for counting characters based on formatting and content
function measurePlatformCharCount(
  platform: Platform,
  formattedText: string,
): number {
  switch (platform) {
    case "TELEGRAM":
      return stripMarkdown(TELEGRAM_MARKDOWN_RULES, formattedText).length;
    case "SITE":
      return stripMarkdown(SITE_MARKDOWN_RULES, formattedText).length;
    case "TWITTER":
      return countXCharacters(formattedText);
    case "DISCORD":
    case "FACEIT":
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
