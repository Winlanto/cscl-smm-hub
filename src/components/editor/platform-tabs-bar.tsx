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
      className="grid w-full min-w-0 grid-cols-1 gap-2 min-[360px]:grid-cols-2 sm:flex sm:flex-wrap sm:items-stretch"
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
            className={`flex min-w-0 items-stretch sm:min-w-[152px] rounded-lg border ${
              !isEnabled
                ? `border-border/60 bg-background/60 opacity-55 ${
                    isLocked ? "" : "hover:border-primary/40 hover:opacity-80"
                  }`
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
                className="flex shrink-0 cursor-pointer items-center justify-center rounded-l-lg px-3 hover:bg-primary/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
              >
                <span
                  aria-hidden="true"
                  className={`flex h-4 w-4 items-center justify-center rounded border ${
                    isEnabled
                      ? "border-primary bg-primary text-background"
                      : "border-border bg-background"
                  }`}
                >
                  {isEnabled ? (
                    <svg viewBox="0 0 16 16" fill="none" className="h-3 w-3">
                      <path
                        d="m3.5 8 3 3 6-6"
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="2"
                      />
                    </svg>
                  ) : null}
                </span>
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
              disabled={!isEnabled && isLocked}
              onClick={() => {
                if (isEnabled) {
                  onPlatformSelect(platform);
                } else {
                  // Enabling a platform also selects its tab in the parent form
                  onPlatformToggle(platform, true);
                }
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
              className={`flex min-w-0 flex-1 cursor-pointer flex-col items-start justify-center gap-1 py-2 pr-2 text-left text-sm font-medium text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed ${
                isLocked ? "rounded-lg pl-2" : "rounded-r-lg pl-1"
              }`}
            >
              <span className="flex w-full min-w-0 items-center gap-1.5">
                <span className="min-w-0 break-words">{config.label}</span>
                {status && isEnabled && isLocked ? (
                  <PlatformStatusDot status={status} />
                ) : null}
              </span>
              <span
                className={`max-w-full break-words font-mono text-xs tabular-nums ${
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
