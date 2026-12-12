"use client";

import {
  ACTIVE_PLATFORMS,
  PLATFORM_REGISTRY,
  type ActivePlatform,
} from "@/config/platforms";
import type {
  EditorPlatformLimits,
  EditorTargetStatus,
} from "@/components/editor/editor-types";
import { PlatformStatusDot } from "@/components/posts/status-badge";

type PlatformTabsBarProps = {
  enabledPlatforms: readonly ActivePlatform[];
  selectedPlatform: ActivePlatform | null;
  limitsByPlatform: ReadonlyMap<ActivePlatform, EditorPlatformLimits>;
  onPlatformToggle: (platform: ActivePlatform, isEnabled: boolean) => void;
  onPlatformSelect: (platform: ActivePlatform) => void;
  locked?: Partial<Record<ActivePlatform, boolean>>;
  statuses?: Partial<Record<ActivePlatform, EditorTargetStatus>>;
};

export default function PlatformTabsBar({
  enabledPlatforms,
  selectedPlatform,
  limitsByPlatform,
  onPlatformToggle,
  onPlatformSelect,
  locked,
  statuses,
}: PlatformTabsBarProps) {
  return (
    <div
      role="group"
      aria-label="Target platforms"
      className="flex items-stretch gap-2.5 overflow-x-auto pb-1 snap-x snap-mandatory"
    >
      {ACTIVE_PLATFORMS.map((platform) => {
        const config = PLATFORM_REGISTRY[platform];
        const limits = limitsByPlatform.get(platform);
        const isEnabled = enabledPlatforms.includes(platform);
        const isSelected = selectedPlatform === platform;
        const isInvalid = limits?.isValid === false;
        const isLocked = locked?.[platform] === true;
        const status = statuses?.[platform];

        return (
          <div
            key={platform}
            className={`flex shrink-0 min-w-[152px] snap-start items-stretch gap-2 rounded-lg border p-2 ${
              !isEnabled
                ? "border-border/60 bg-background/60 opacity-55"
                : isSelected
                  ? isInvalid
                    ? "border-danger bg-danger/10"
                    : "border-primary bg-primary/10"
                  : isInvalid
                    ? "border-danger/70 bg-danger/5"
                    : "border-border bg-surface hover:border-primary/40"
            }`}
          >
            {!isLocked ? (
              <button
                type="button"
                role="checkbox"
                aria-checked={isEnabled}
                aria-label={`Enable ${config.label}`}
                onClick={(event) => {
                  event.stopPropagation();
                  onPlatformToggle(platform, !isEnabled);
                }}
                className={`my-auto flex h-4 w-4 shrink-0 items-center justify-center rounded border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                  isEnabled
                    ? "border-primary bg-primary text-background"
                    : "border-border bg-background"
                }`}
              >
                {isEnabled ? (
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 16 16"
                    fill="none"
                    className="h-3 w-3"
                  >
                    <path
                      d="m3.5 8 3 3 6-6"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                    />
                  </svg>
                ) : null}
              </button>
            ) : null}
            <button
              type="button"
              aria-pressed={isSelected}
              aria-controls={
                isSelected && (isEnabled || isLocked) && limits !== undefined
                  ? `platform-editor-${platform}`
                  : undefined
              }
              data-platform-view
              disabled={!isEnabled && !isLocked}
              onClick={() => {
                if (isEnabled || isLocked) onPlatformSelect(platform);
              }}
              onKeyDown={(event) => {
                if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
                  return;
                }

                const viewButtons = Array.from(
                  event.currentTarget
                    .closest('[role="group"]')
                    ?.querySelectorAll<HTMLButtonElement>(
                      "[data-platform-view]",
                    ) ?? [],
                );
                const currentIndex = viewButtons.indexOf(event.currentTarget);
                if (currentIndex < 0) return;

                event.preventDefault();
                const direction = event.key === "ArrowRight" ? 1 : -1;
                for (let offset = 1; offset < viewButtons.length; offset += 1) {
                  const nextIndex =
                    (currentIndex + direction * offset + viewButtons.length) %
                    viewButtons.length;
                  const nextButton = viewButtons[nextIndex];
                  if (nextButton && !nextButton.disabled) {
                    nextButton.focus();
                    break;
                  }
                }
              }}
              className="flex min-w-0 flex-1 flex-col items-start justify-center gap-1 text-left text-sm font-medium text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed"
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate">{config.label}</span>
                {status && isEnabled && isLocked ? (
                  <PlatformStatusDot status={status} />
                ) : null}
              </span>
              <span
                className={`font-mono text-xs tabular-nums ${
                  !isEnabled
                    ? "text-muted"
                    : isInvalid
                      ? "text-danger"
                      : "text-muted"
                }`}
              >
                {!isEnabled ? "Off · " : null}
                {limits?.charCount ?? 0}/{limits?.maxChars ?? 0}
                {isInvalid ? (
                  <span
                    aria-label="Over platform limit"
                    className="font-semibold text-danger"
                  >
                    {" "}
                    ⚠
                  </span>
                ) : null}
              </span>
            </button>
          </div>
        );
      })}
    </div>
  );
}
