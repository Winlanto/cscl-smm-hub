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
      role="tablist"
      aria-label="Platform targets"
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
            role="presentation"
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
            <button
              type="button"
              role="tab"
              aria-selected={isSelected}
              disabled={!isEnabled && !isLocked}
              onClick={() => {
                if (isEnabled || isLocked) onPlatformSelect(platform);
              }}
              className="flex min-w-0 flex-1 flex-col items-start justify-center gap-1 text-left text-sm font-medium text-foreground disabled:cursor-not-allowed"
            >
              <span className="truncate">{config.label}</span>
              {status ? (
                <span className="rounded border border-border px-1.5 py-0.5 text-[10px] font-medium text-muted">
                  {status}
                </span>
              ) : null}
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
                    {" "}⚠
                  </span>
                ) : null}
              </span>
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={isEnabled}
              aria-label={`Toggle ${config.label}`}
              disabled={isLocked}
              onClick={() => onPlatformToggle(platform, !isEnabled)}
              className={`relative my-auto h-5 w-9 shrink-0 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                isEnabled ? "bg-primary" : "bg-border"
              }`}
            >
              <span
                aria-hidden="true"
                className={`absolute start-0.5 top-0.5 h-4 w-4 rounded-full bg-background transition-transform ${
                  isEnabled ? "translate-x-4" : "translate-x-0"
                }`}
              />
            </button>
          </div>
        );
      })}
    </div>
  );
}
