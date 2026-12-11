"use client";

import { useRouter } from "next/navigation";
import {
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  ACTIVE_PLATFORMS,
  evaluatePlatformLimits,
  PLATFORM_REGISTRY,
} from "@/config/platforms";
import type { Platform } from "@/generated/prisma/enums";
import { createPost, getPresignedUploadUrl } from "@/modules/posts/actions";
import { POST_CATEGORIES, type SubmitIntent } from "@/modules/posts/schema";
import {
  detectImageMimeFromBytes,
  isAllowedImageMime,
  isValidImageSize,
} from "@/services/storage/media";

export default function CreatePostForm() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const contentTextareaRef = useRef<HTMLTextAreaElement>(null);
  const previewUrlRef = useRef<string | null>(null);
  const fileSelectionIdRef = useRef(0);
  const isSubmittingRef = useRef(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] =
    useState<(typeof POST_CATEGORIES)[number]>("ANNOUNCEMENTS");
  const [targetContents, setTargetContents] = useState<
    Partial<Record<Platform, string>>
  >({});
  const [enabledPlatforms, setEnabledPlatforms] = useState<
    (typeof ACTIVE_PLATFORMS)[number][]
  >(() => [...ACTIVE_PLATFORMS]);
  const [selectedPlatform, setSelectedPlatform] = useState<
    (typeof ACTIVE_PLATFORMS)[number] | null
  >(() => ACTIVE_PLATFORMS[0] ?? null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittingIntent, setSubmittingIntent] = useState<SubmitIntent | null>(
    null,
  );
  const [showPublishConfirmation, setShowPublishConfirmation] = useState(false);

  const limitsByPlatform = new Map(
    ACTIVE_PLATFORMS.map((platform) => [
      platform,
      evaluatePlatformLimits({
        platform,
        text: targetContents[platform] ?? "",
        title,
        hasMedia: file !== null,
      }),
    ]),
  );
  const trimmedTitle = title.trim();
  const canSaveDraft =
    trimmedTitle.length > 0 &&
    trimmedTitle.length <= 100 &&
    enabledPlatforms.every((platform) => {
      const content = targetContents[platform] ?? "";
      const limits = limitsByPlatform.get(platform);
      return content.trim().length > 0 && limits?.isValid === true;
    });
  const canPublish = canSaveDraft && enabledPlatforms.length >= 1;
  const resolveActivePlatform = (): Platform | null =>
    selectedPlatform && enabledPlatforms.includes(selectedPlatform)
      ? selectedPlatform
      : (enabledPlatforms[0] ?? null);
  const activePlatform = resolveActivePlatform();
  const activeLimits = activePlatform
    ? evaluatePlatformLimits({
        platform: activePlatform,
        text: targetContents[activePlatform] ?? "",
        title,
        hasMedia: file !== null,
      })
    : undefined;
  const previewTitle = title.trim().length > 0 ? title.trim() : "[Title]";
  const getGhostHeader = (selectedPlatform: Platform) => {
    switch (selectedPlatform) {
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
  };
  const ghostHeader = activePlatform
    ? getGhostHeader(activePlatform)
    : null;

  useEffect(
    () => () => {
      fileSelectionIdRef.current += 1;
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    },
    [],
  );

  const clearSelectedFile = () => {
    fileSelectionIdRef.current += 1;
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setFile(null);
    setPreviewUrl(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleSelectedFile = async (selectedFile: File | undefined) => {
    if (!selectedFile) return;

    const selectionId = ++fileSelectionIdRef.current;
    let validationError: string | null = null;

    if (!isAllowedImageMime(selectedFile.type)) {
      validationError = "Choose a PNG or JPEG image.";
    } else if (!isValidImageSize(selectedFile.size)) {
      validationError = "Image must be between 1 byte and 5 MB.";
    } else {
      try {
        const bytes = new Uint8Array(
          await selectedFile.slice(0, 8).arrayBuffer(),
        );
        if (selectionId !== fileSelectionIdRef.current) return;
        if (detectImageMimeFromBytes(bytes) !== selectedFile.type) {
          validationError =
            "The selected file does not match its PNG/JPEG type.";
        }
      } catch {
        if (selectionId !== fileSelectionIdRef.current) return;
        validationError = "Could not read the selected image.";
      }
    }

    if (selectionId !== fileSelectionIdRef.current) return;

    if (validationError) {
      clearSelectedFile();
      setError(validationError);
      return;
    }

    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    const nextPreviewUrl = URL.createObjectURL(selectedFile);
    previewUrlRef.current = nextPreviewUrl;
    setFile(selectedFile);
    setPreviewUrl(nextPreviewUrl);
    setError(null);
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    void handleSelectedFile(event.target.files?.[0]);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (!isSubmitting) {
      void handleSelectedFile(event.dataTransfer.files[0]);
    }
  };

  const submitPost = async (intent: SubmitIntent) => {
    const isValidForIntent = intent === "draft" ? canSaveDraft : canPublish;
    if (!isValidForIntent || isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setError(null);
    setIsSubmitting(true);
    setSubmittingIntent(intent);
    setShowPublishConfirmation(false);

    try {
      const mediaUrls: string[] = [];
      if (file) {
        const uploadResult = await getPresignedUploadUrl({
          contentType: file.type,
          contentLength: file.size,
        });
        if (!uploadResult.success) {
          setError(uploadResult.error);
          return;
        }

        const uploadResponse = await fetch(uploadResult.data.putUrl, {
          method: "PUT",
          headers: { "Content-Type": file.type },
          body: file,
          signal: AbortSignal.timeout(10000),
        });
        if (!uploadResponse.ok) {
          setError("Image upload failed. Please try again.");
          return;
        }
        mediaUrls.push(uploadResult.data.publicUrl);
      }

      const createResult = await createPost({
        title: trimmedTitle,
        category,
        targets: enabledPlatforms.map((platform) => ({
          platform,
          content: (targetContents[platform] ?? "").trim(),
        })),
        mediaUrls,
        intent,
      });
      if (!createResult.success) {
        setError(createResult.error);
        return;
      }

      router.push("/posts");
    } catch {
      setError(
        file
          ? "Image upload or post creation failed. Check your connection and try again."
          : "Post creation failed. Check your connection and try again.",
      );
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      setSubmittingIntent(null);
    }
  };

  const handleDraftSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitPost("draft");
  };

  const togglePlatform = (
    platform: (typeof ACTIVE_PLATFORMS)[number],
    isEnabled: boolean,
  ) => {
    const nextEnabledPlatforms = ACTIVE_PLATFORMS.filter((enabled) =>
      enabled === platform ? isEnabled : enabledPlatforms.includes(enabled),
    );
    setEnabledPlatforms(nextEnabledPlatforms);

    if (isEnabled) {
      setSelectedPlatform(platform);
    } else if (!isEnabled && selectedPlatform === platform) {
      const platformIndex = ACTIVE_PLATFORMS.indexOf(platform);
      const nextPlatform =
        ACTIVE_PLATFORMS.slice(platformIndex + 1).find((candidate) =>
          nextEnabledPlatforms.includes(candidate),
        ) ??
        ACTIVE_PLATFORMS.slice(0, platformIndex).find((candidate) =>
          nextEnabledPlatforms.includes(candidate),
        ) ??
        null;
      setSelectedPlatform(nextPlatform);
    }
  };

  const formatFileSize = (bytes: number) =>
    bytes >= 1024 * 1024
      ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
      : `${Math.max(1, Math.round(bytes / 1024))} KB`;

  return (
    <form
      onSubmit={handleDraftSubmit}
      className="flex flex-col gap-5 rounded-xl border border-border bg-surface p-5 sm:p-6"
    >
      <fieldset
        disabled={isSubmitting}
        className="flex flex-col gap-5 border-0 p-0"
      >
        {error ? (
          <div
            role="alert"
            className="rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger"
          >
            {error}
          </div>
        ) : null}

        <div className="flex flex-col gap-2">
          <label
            htmlFor="post-title"
            className="text-sm font-medium text-foreground"
          >
            Title
          </label>
          <input
            id="post-title"
            name="title"
            type="text"
            required
            maxLength={100}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
          />
          <span className="text-right text-xs text-muted tabular-nums">
            {title.length}/100
          </span>
        </div>

        <div className="flex flex-col gap-2">
          <label
            htmlFor="post-category"
            className="text-sm font-medium text-foreground"
          >
            Category
          </label>
          <select
            id="post-category"
            name="category"
            value={category}
            onChange={(event) => {
              const selectedCategory = POST_CATEGORIES.find(
                (postCategory) => postCategory === event.target.value,
              );
              if (selectedCategory) setCategory(selectedCategory);
            }}
            className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
          >
            {POST_CATEGORIES.map((postCategory) => (
              <option key={postCategory} value={postCategory}>
                {postCategory}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-3">
          <div
            role="tablist"
            aria-label="Platform targets"
            className="flex items-stretch gap-2.5 overflow-x-auto pb-1 snap-x snap-mandatory"
          >
            {ACTIVE_PLATFORMS.map((platform) => {
              const config = PLATFORM_REGISTRY[platform];
              const limits = limitsByPlatform.get(platform);
              const isEnabled = enabledPlatforms.includes(platform);
              const isSelected = activePlatform === platform;
              const isInvalid = limits?.isValid === false;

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
                    disabled={!isEnabled}
                    onClick={() => {
                      if (isEnabled) setSelectedPlatform(platform);
                    }}
                    className="flex min-w-0 flex-1 flex-col items-start justify-center gap-1 text-left text-sm font-medium text-foreground disabled:cursor-not-allowed"
                  >
                    <span className="truncate">{config.label}</span>
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        !isEnabled
                          ? "text-muted"
                          : isInvalid
                            ? "text-danger"
                            : "text-muted"
                      }`}
                    >
                      {isEnabled
                        ? `${limits?.charCount ?? 0}/${limits?.maxChars ?? 0}`
                        : "Off"}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isEnabled}
                    aria-label={`Toggle ${config.label}`}
                    onClick={() => togglePlatform(platform, !isEnabled)}
                    className={`relative my-auto h-5 w-9 shrink-0 rounded-full transition-colors ${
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

          {activePlatform && activeLimits ? (
            <div className="flex min-w-0 flex-col">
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
                  activeLimits.isValid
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
                  value={targetContents[activePlatform] ?? ""}
                  onChange={(event) => {
                    const nextContent = event.target.value;
                    setTargetContents((current) => ({
                      ...current,
                      [activePlatform]: nextContent,
                    }));
                  }}
                  aria-invalid={!activeLimits.isValid}
                  className={`w-full resize-y bg-transparent px-3.5 pb-2.5 text-sm leading-relaxed text-foreground focus:outline-none ${
                    ghostHeader === null ? "pt-2.5" : "pt-0"
                  }`}
                />
              </div>
              <div
                className={`mt-1.5 flex items-center justify-end gap-3 font-mono text-xs tabular-nums ${
                  activeLimits.isValid ? "text-muted" : "text-danger"
                }`}
              >
                <span>
                  {activeLimits.charCount}/{activeLimits.maxChars}
                </span>
                {activeLimits.maxLines !== null ? (
                  <span>
                    {activeLimits.lineCount}/{activeLimits.maxLines} lines
                  </span>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-border bg-background px-4 py-6 text-sm text-muted">
              <p className="font-medium text-foreground">
                All platforms are toggled off
              </p>
              <p className="mt-1">
                You can still click &quot;Save Draft&quot; to save the post
                envelope, or toggle a platform on to edit copy.
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-3">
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
          {previewUrl ? (
            <div className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-3 sm:flex-row sm:items-center">
              <div className="aspect-video w-full shrink-0 overflow-hidden rounded-md border border-border bg-background sm:w-44">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="Selected banner preview"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-3">
                <div className="min-w-0">
                  <p
                    title={file?.name}
                    className="truncate text-sm font-medium text-foreground"
                  >
                    {file?.name}
                  </p>
                  <p className="font-mono text-xs text-muted tabular-nums">
                    {file ? formatFileSize(file.size) : ""}
                  </p>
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
                      clearSelectedFile();
                      setError(null);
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
              <span className="text-xs text-muted">
                PNG or JPEG · up to 5 MB
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-col justify-end gap-3 border-t border-border pt-5 sm:flex-row">
          <button
            type="submit"
            disabled={!canSaveDraft || isSubmitting}
            className="rounded-md border border-border px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-border/50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting
              ? submittingIntent === "publish"
                ? "Publishing..."
                : "Saving..."
              : "Save Draft"}
          </button>
          <button
            type="button"
            disabled={!canPublish || isSubmitting}
            onClick={() => setShowPublishConfirmation(true)}
            className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-primary/80 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Publish Now
          </button>
        </div>

        {showPublishConfirmation ? (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="publish-confirmation-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4"
          >
            <div className="w-full max-w-md rounded-xl border border-border bg-surface p-6 shadow-xl">
              <h2
                id="publish-confirmation-title"
                className="text-lg font-semibold text-foreground"
              >
                Publish this post now?
              </h2>
              <p className="mt-2 text-sm text-muted">
                This will immediately send the post to every enabled platform.
              </p>
              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowPublishConfirmation(false)}
                  className="rounded-md border border-border px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-border/50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!canPublish || isSubmitting}
                  onClick={() => void submitPost("publish")}
                  className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-primary/80 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Confirm Publish
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </fieldset>
    </form>
  );
}
