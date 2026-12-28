import { isActivePlatform, type ActivePlatform } from "@/config/platforms";
import type { Platform } from "@/generated/prisma/enums";
import { discordAdapter } from "./discord";
import type { SocialPlatformAdapter } from "./types";
import { telegramAdapter } from "./telegram";
import { siteAdapter } from "./site";
import { twitterAdapter } from "./twitter";

// A registry of active social platform adapters, mapping each active platform to its corresponding adapter implementation. This allows for easy retrieval of the appropriate adapter based on the platform being used.
const ADAPTER_REGISTRY = {
  DISCORD: discordAdapter,
  TELEGRAM: telegramAdapter,
  SITE: siteAdapter,
  TWITTER: twitterAdapter,
} as const satisfies Record<ActivePlatform, SocialPlatformAdapter>;

export function getSocialAdapter(
  platform: ActivePlatform,
): SocialPlatformAdapter;

export function getSocialAdapter(
  platform: Platform,
): SocialPlatformAdapter | null;

export function getSocialAdapter(
  platform: Platform,
): SocialPlatformAdapter | null {
  if (!isActivePlatform(platform)) {
    return null;
  }
  return ADAPTER_REGISTRY[platform];
}
