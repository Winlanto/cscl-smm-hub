"use client";

import { type ChangeEvent, type DragEvent, useRef, useState } from "react";

type PostBannerFieldProps = {
  file: File | null;
  previewUrl: string | null;
  isSubmitting: boolean;
  onFileSelected: (file: File | undefined) => void;
  onRemove: () => void;
  readOnly?: boolean;
  existingBannerUrl?: string | null;
};

function formatFileSize(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function PostBannerField({
  file,
  previewUrl,
  isSubmitting,
  onFileSelected,
  onRemove,
  readOnly = false,
  existingBannerUrl = null,
}: PostBannerFieldProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  if (readOnly) {
    return (
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-foreground">
            Banner Image
          </span>
          <span className="rounded-full bg-border/50 px-2.5 py-1 text-xs font-medium text-muted">
            Locked after publishing
          </span>
        </div>
        {existingBannerUrl ? (
          <div className="mx-auto w-fit max-w-full overflow-hidden rounded-lg border border-border bg-background/40">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={existingBannerUrl}
              alt="Post banner"
              className="block max-h-72 w-auto max-w-full object-contain"
            />
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-border bg-background px-4 py-3 text-xs text-muted">
            No banner attached
          </p>
        )}
      </div>
    );
  }

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selectedFile = event.target.files?.[0];
    event.target.value = "";
    onFileSelected(selectedFile);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (!isSubmitting) {
      onFileSelected(event.dataTransfer.files[0]);
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <label
        htmlFor="post-image"
        className="text-sm font-medium text-foreground"
      >
        Banner image (optional)
      </label>
      <input
        ref={fileInputRef}
        id="post-image"
        name="image"
        type="file"
        accept="image/png,image/jpeg"
        onChange={handleFileChange}
        className="sr-only"
      />
      {previewUrl || existingBannerUrl ? (
        <div className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-3 sm:flex-row sm:items-center">
          <div className="aspect-video w-full shrink-0 overflow-hidden rounded-md border border-border bg-background sm:w-44">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl ?? existingBannerUrl ?? ""}
              alt={previewUrl ? "Selected banner preview" : "Current banner"}
              className="h-full w-full object-cover"
            />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <div className="min-w-0">
              <p
                title={file?.name ?? undefined}
                className="truncate text-sm font-medium text-foreground"
              >
                {file?.name ?? "Current banner"}
              </p>
              {file ? (
                <p className="font-mono text-xs text-muted tabular-nums">
                  {formatFileSize(file.size)}
                </p>
              ) : null}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  if (fileInputRef.current) {
                    fileInputRef.current.value = "";
                    fileInputRef.current.click();
                  }
                }}
                className="rounded-md border border-border px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-border/50"
              >
                Replace
              </button>
              <button
                type="button"
                onClick={() => {
                  if (fileInputRef.current) {
                    fileInputRef.current.value = "";
                  }
                  onRemove();
                }}
                className="rounded-md border border-border px-3 py-2 text-sm font-medium text-muted transition-colors hover:bg-border/50 hover:text-foreground"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div
          role="button"
          tabIndex={0}
          aria-label="Click to select or drag and drop a banner"
          aria-disabled={isSubmitting}
          onClick={() => {
            if (!isSubmitting) fileInputRef.current?.click();
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              if (!isSubmitting) fileInputRef.current?.click();
            }
          }}
          onDragOver={(event) => {
            event.preventDefault();
            if (!isSubmitting) setIsDragging(true);
          }}
          onDragLeave={(event) => {
            if (
              !(event.relatedTarget instanceof Node) ||
              !event.currentTarget.contains(event.relatedTarget)
            ) {
              setIsDragging(false);
            }
          }}
          onDrop={handleDrop}
          className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center transition-colors ${
            isDragging
              ? "border-primary bg-primary/5"
              : "border-border bg-surface/40 hover:border-primary/50"
          } ${isSubmitting ? "pointer-events-none opacity-50" : ""}`}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            className="h-7 w-7 text-primary"
          >
            <path
              d="M12 16V4m0 0L7 9m5-5 5 5M5 14v5h14v-5"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="text-sm font-medium text-foreground">
            Click to select or drag &amp; drop a banner
          </span>
          <span className="text-xs text-muted">PNG or JPEG · up to 5 MB</span>
        </div>
      )}
    </div>
  );
}
