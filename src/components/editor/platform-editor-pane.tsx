"use client";

import { useRef } from "react";
import {
  DISCORD_CHANNELS,
  getDiscordChannelByKey,
  PLATFORM_REGISTRY,
} from "@/config/platforms";
import type { PostCategory } from "@/generated/prisma/enums";
import type { Platform } from "@/generated/prisma/enums";
import {
  getGhostHeader,
  type EditorPlatformLimits,
} from "@/components/editor/editor-types";

type PlatformEditorPaneProps = {
  activePlatform: Platform | null;
  title: string;
  content: string;
  limits: EditorPlatformLimits | undefined;
  onContentChange: (platform: Platform, content: string) => void;
  readOnly?: boolean;
  category?: PostCategory;
  isSponsored?: boolean;
  discordChannelKey?: string;
  onDiscordChannelChange?: (channelKey: string) => void;
  isLocked?: boolean;
  isSubmitting?: boolean;
  recreate?: boolean;
  // Passed only for a published REPLACE_ON_EDIT target; renders the "Recreate post" checkbox
  onRecreateChange?: (recreate: boolean) => void;
};

export default function PlatformEditorPane({
  activePlatform,
  title,
  content,
  limits,
  onContentChange,
  readOnly = false,
  category = "ANNOUNCEMENTS",
  isSponsored = false,
  discordChannelKey = "announcements",
  onDiscordChannelChange,
  isLocked = false,
  isSubmitting = false,
  recreate = false,
  onRecreateChange,
}: PlatformEditorPaneProps) {
  const contentTextareaRef = useRef<HTMLTextAreaElement>(null);

  if (!activePlatform || !limits) {
    return (
      <div className="rounded-lg border border-dashed border-border bg-background px-4 py-6 text-sm text-muted">
        <p className="font-medium text-foreground">
          All platforms are toggled off
        </p>
        <p className="mt-1">
          You can still click &quot;Save Draft&quot; to save the post envelope,
          or toggle a platform on to edit copy.
        </p>
      </div>
    );
  }

  const ghostHeader = getGhostHeader(activePlatform, title);
  const selectedChannel = getDiscordChannelByKey(discordChannelKey);
  const softWarning =
    activePlatform === "DISCORD" && selectedChannel
      ? selectedChannel.category !== category
        ? `The ${category} post category differs from the ${selectedChannel.category} Discord channel category.`
        : selectedChannel.isSponsored && !isSponsored
          ? "This partner channel is selected, but the post is not marked as sponsored."
          : null
      : null;
  const channelOptions = [
    ...DISCORD_CHANNELS.filter((channel) => !channel.archived),
    ...DISCORD_CHANNELS.filter((channel) => channel.archived),
  ];

  return (
    <div
      id={`platform-editor-${activePlatform}`}
      className="flex min-w-0 flex-col"
    >
      {activePlatform === "DISCORD" ? (
        <div className="mb-3 flex flex-col gap-2">
          <label
            htmlFor="discord-channel-key"
            className="text-sm font-medium text-foreground"
          >
            Discord Channel
          </label>
          <select
            id="discord-channel-key"
            name="discordChannelKey"
            value={discordChannelKey}
            disabled={isLocked || isSubmitting}
            onChange={(event) => onDiscordChannelChange?.(event.target.value)}
            className="w-full min-w-0 rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary disabled:cursor-not-allowed disabled:opacity-60"
          >
            {discordChannelKey === "default" ? (
              <option value="default">Default channel</option>
            ) : null}
            {!DISCORD_CHANNELS.some((channel) => channel.key === discordChannelKey) &&
            discordChannelKey !== "default" ? (
              <option value={discordChannelKey}>{discordChannelKey}</option>
            ) : null}
            {channelOptions.map((channel) => (
              <option
                key={channel.key}
                value={channel.key}
                disabled={channel.archived}
              >
                {channel.label}
                {channel.archived ? " (archived)" : ""}
              </option>
            ))}
          </select>
          {softWarning ? (
            <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning">
              Soft Warning: {softWarning}
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-2">
        <label
          htmlFor={`target-content-${activePlatform}`}
          className="text-sm font-medium text-foreground"
        >
          {PLATFORM_REGISTRY[activePlatform].label} content
        </label>
        {activePlatform === "SITE" ? (
          <span className="font-mono text-xs text-muted">
            Title sent as separate article field
          </span>
        ) : null}
      </div>
      <div
        className={`mt-2 rounded-lg border bg-background transition-colors ${
          limits.isValid
            ? "border-border focus-within:border-primary"
            : "border-danger focus-within:border-danger"
        }`}
      >
        {ghostHeader ? (
          <label
            htmlFor={`target-content-${activePlatform}`}
            onClick={() => contentTextareaRef.current?.focus()}
            className={`block cursor-text select-none break-words px-3.5 pt-2.5 text-sm leading-relaxed text-muted ${ghostHeader.bottomPadding} ${
              title.trim().length === 0 ? "text-muted/60" : ""
            }`}
          >
            {ghostHeader.text}
          </label>
        ) : null}
        <textarea
          ref={contentTextareaRef}
          id={`target-content-${activePlatform}`}
          name="content"
          rows={10}
          value={content}
          readOnly={readOnly}
          onChange={(event) =>
            onContentChange(activePlatform, event.target.value)
          }
          aria-invalid={!limits.isValid}
          className={`w-full resize-y bg-transparent px-3.5 pb-2.5 text-sm leading-relaxed text-foreground focus:outline-none read-only:cursor-default ${
            ghostHeader === null ? "pt-2.5" : "pt-0"
          }`}
        />
      </div>
      <div
        className={`mt-1.5 flex items-center justify-end gap-3 font-mono text-xs tabular-nums ${
          limits.isValid ? "text-muted" : "text-danger"
        }`}
      >
        <span>
          {limits.charCount}/{limits.maxChars}
        </span>
        {limits.maxLines !== null ? (
          <span>
            {limits.lineCount}/{limits.maxLines} lines
          </span>
        ) : null}
      </div>
      {onRecreateChange ? (
        <div className="mt-3">
          <label className="flex items-center gap-2 text-sm font-medium text-foreground">
            <input
              type="checkbox"
              checked={recreate}
              disabled={isSubmitting}
              onChange={(event) => onRecreateChange(event.target.checked)}
              className="size-4 accent-primary"
            />
            Recreate post
          </label>
          <p className="mt-1 text-xs text-muted">
            Deletes the published post and publishes it again, so views and
            replies are lost. Left unchecked, changes to this tab are not sent
            or saved.
          </p>
        </div>
      ) : null}
    </div>
  );
}
