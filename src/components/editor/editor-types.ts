"use client";

import { PLATFORM_REGISTRY } from "@/config/platforms";
import type { PlatformLimitEvaluation } from "@/config/platforms";
import type { Platform } from "@/generated/prisma/enums";

export type EditorTargetStatus = "PENDING" | "PUBLISHED" | "FAILED";

export type GhostHeader = {
  text: string;
  bottomPadding: "pb-3" | "pb-0";
} | null;

export function getGhostHeader(platform: Platform, title: string): GhostHeader {
  const previewTitle = title.trim().length > 0 ? title.trim() : "[Title]";

  switch (platform) {
    case "DISCORD":
      return { text: `# ${previewTitle}`, bottomPadding: "pb-3" };
    case "TELEGRAM":
      return { text: `**${previewTitle}**`, bottomPadding: "pb-3" };
    case "TWITTER":
      return { text: previewTitle, bottomPadding: "pb-3" };
    case "FACEIT":
      return { text: previewTitle, bottomPadding: "pb-0" };
    case "SITE":
      return null;
  }
}

export type EditorPlatform = keyof typeof PLATFORM_REGISTRY;
export type EditorPlatformLimits = PlatformLimitEvaluation;
