"use client";

import { useRef } from "react";
import { PLATFORM_REGISTRY } from "@/config/platforms";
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
};

export default function PlatformEditorPane({
  activePlatform,
  title,
  content,
  limits,
  onContentChange,
  readOnly = false,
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

  return (
    <div
      id={`platform-editor-${activePlatform}`}
      className="flex min-w-0 flex-col"
    >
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
    </div>
  );
}
