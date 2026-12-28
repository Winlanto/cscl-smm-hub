"use client";

import { type ChangeEvent, type DragEvent, useRef, useState } from "react";
import BannerDialog from "@/components/editor/banner-dialog";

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
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const bannerUrl = previewUrl ?? existingBannerUrl;
  const openBanner = () => dialogRef.current?.showModal();
  const bannerThumbnail = bannerUrl ? (
    <>
      <button
        type="button"
        aria-label="View full banner"
        onClick={openBanner}
        className="aspect-video w-full shrink-0 cursor-zoom-in overflow-hidden rounded-md border border-border bg-background outline-none transition-colors hover:border-primary/50 focus-visible:ring-2 focus-visible:ring-primary sm:w-44"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={bannerUrl} alt="" className="h-full w-full object-cover" />
      </button>
      <BannerDialog ref={dialogRef} src={bannerUrl} />
    </>
  ) : null;

  if (readOnly) {
    return (
      <div className="flex min-w-0 flex-col gap-3">
        <p className="text-sm font-medium text-foreground">Banner image</p>
        {bannerUrl ? (
          <div className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-3 sm:flex-row sm:items-center">
            {bannerThumbnail}
            <div className="flex min-w-0 flex-1 flex-col items-start gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">
                  Current banner
                </p>
                <p className="mt-1 text-xs text-muted">
                  Locked after publishing. To change it, use Unpublish to Draft
                  in the Danger Zone.
                </p>
              </div>
              <button
                type="button"
                onClick={openBanner}
                className="rounded-md border border-border px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-border/50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                View banner
              </button>
            </div>
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-border bg-background px-4 py-3 text-xs text-muted">
            No banner attached. Locked after publishing.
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
      {bannerUrl ? (
        <div className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-3 sm:flex-row sm:items-center">
          {bannerThumbnail}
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
                className="rounded-md border border-border px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-border/50 disabled:cursor-not-allowed disabled:opacity-60"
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
                className="rounded-md border border-danger/40 px-3 py-2 text-sm font-medium text-danger transition-colors hover:bg-danger/10 disabled:cursor-not-allowed disabled:opacity-60"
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
