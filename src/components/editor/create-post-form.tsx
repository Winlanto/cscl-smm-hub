"use client";

import { useRouter } from "next/navigation";
import {
  type ChangeEvent,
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
  const previewUrlRef = useRef<string | null>(null);
  const fileSelectionIdRef = useRef(0);
  const isSubmittingRef = useRef(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] =
    useState<(typeof POST_CATEGORIES)[number]>("ANNOUNCEMENTS");
  const [targetContents, setTargetContents] = useState<
    Partial<Record<(typeof ACTIVE_PLATFORMS)[number], string>>
  >({});
  const [enabledPlatforms, setEnabledPlatforms] = useState<
    (typeof ACTIVE_PLATFORMS)[number][]
  >(() => [...ACTIVE_PLATFORMS]);
  const [selectedPlatform, setSelectedPlatform] = useState<
    (typeof ACTIVE_PLATFORMS)[number] | null
  >(() => ACTIVE_PLATFORMS[0] ?? null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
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

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const selectedFile = event.target.files?.[0];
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
    const nextEnabledPlatforms = isEnabled
      ? [...enabledPlatforms, platform]
      : enabledPlatforms.filter((enabled) => enabled !== platform);
    setEnabledPlatforms(nextEnabledPlatforms);

    if (isEnabled && selectedPlatform === null) {
      setSelectedPlatform(platform);
    } else if (!isEnabled && selectedPlatform === platform) {
      setSelectedPlatform(
        nextEnabledPlatforms[0] ?? ACTIVE_PLATFORMS[0] ?? null,
      );
    }
  };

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
            aria-label="Platform targets"
            className="flex gap-2 overflow-x-auto border-b border-border"
          >
            {ACTIVE_PLATFORMS.map((platform) => {
              const config = PLATFORM_REGISTRY[platform];
              const limits = limitsByPlatform.get(platform);
              const isEnabled = enabledPlatforms.includes(platform);

              return (
                <div
                  key={platform}
                  className="flex shrink-0 flex-col items-center gap-2 px-2 pb-2"
                >
                  <button
                    type="button"
                    aria-pressed={selectedPlatform === platform}
                    onClick={() => setSelectedPlatform(platform)}
                    className={`flex flex-col items-center gap-1 text-sm font-medium ${
                      selectedPlatform === platform
                        ? "text-primary"
                        : "text-muted hover:text-foreground"
                    }`}
                  >
                    <span>{config.label}</span>
                    <span
                      className={`text-xs tabular-nums ${
                        limits?.isValid === false ? "text-danger" : "text-muted"
                      }`}
                    >
                      {limits?.charCount ?? 0}/{limits?.maxChars ?? 0}
                      {limits?.maxLines !== null &&
                      limits?.maxLines !== undefined
                        ? ` · ${limits.lineCount}/${limits.maxLines} lines`
                        : ""}
                    </span>
                  </button>
                  <label className="flex items-center gap-1 text-xs text-muted">
                    <input
                      id={`platform-${platform}`}
                      type="checkbox"
                      checked={isEnabled}
                      onChange={(event) =>
                        togglePlatform(platform, event.target.checked)
                      }
                      className="accent-primary"
                    />
                    Enabled
                  </label>
                </div>
              );
            })}
          </div>

          <div className="flex min-w-0 flex-col gap-2">
            <label
              htmlFor={`target-content-${selectedPlatform ?? "none"}`}
              className="text-sm font-medium text-foreground"
            >
              {selectedPlatform
                ? `${PLATFORM_REGISTRY[selectedPlatform].label} content`
                : "Platform content"}
            </label>
            <textarea
              id={`target-content-${selectedPlatform ?? "none"}`}
              name="content"
              rows={10}
              value={
                selectedPlatform ? (targetContents[selectedPlatform] ?? "") : ""
              }
              onChange={(event) => {
                if (!selectedPlatform) return;
                const nextContent = event.target.value;
                setTargetContents((current) => ({
                  ...current,
                  [selectedPlatform]: nextContent,
                }));
              }}
              aria-invalid={
                selectedPlatform
                  ? limitsByPlatform.get(selectedPlatform)?.isValid === false
                  : false
              }
              className={`w-full resize-y rounded-md border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary ${
                selectedPlatform &&
                limitsByPlatform.get(selectedPlatform)?.isValid === false
                  ? "border-danger"
                  : "border-border"
              }`}
            />
            {selectedPlatform ? (
              <span
                className={`text-right text-xs tabular-nums ${
                  limitsByPlatform.get(selectedPlatform)?.isValid === false
                    ? "text-danger"
                    : "text-muted"
                }`}
              >
                {limitsByPlatform.get(selectedPlatform)?.charCount ?? 0}/
                {limitsByPlatform.get(selectedPlatform)?.maxChars ?? 0}
                {limitsByPlatform.get(selectedPlatform)?.maxLines !== null &&
                limitsByPlatform.get(selectedPlatform)?.maxLines !== undefined
                  ? ` · ${limitsByPlatform.get(selectedPlatform)?.lineCount ?? 0}/${limitsByPlatform.get(selectedPlatform)?.maxLines} lines`
                  : ""}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <label
            htmlFor="post-image"
            className="text-sm font-medium text-foreground"
          >
            Banner image (optional, PNG or JPEG up to 5 MB)
          </label>
          <input
            ref={fileInputRef}
            id="post-image"
            name="image"
            type="file"
            accept="image/png,image/jpeg"
            onChange={handleFileChange}
            className="text-sm text-muted file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-border file:px-3 file:py-2 file:font-medium file:text-foreground file:transition-colors hover:file:bg-border/80 active:file:bg-border/60 disabled:pointer-events-none disabled:opacity-50"
          />
          {previewUrl ? (
            <div className="flex flex-wrap items-start gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt="Selected banner preview"
                className="h-32 w-full rounded-md border border-border object-cover sm:w-48"
              />
              <button
                type="button"
                onClick={() => {
                  clearSelectedFile();
                  setError(null);
                }}
                className="rounded-md border border-border px-3 py-2 text-sm font-medium text-muted transition-colors hover:bg-border/50 hover:text-foreground"
              >
                Remove image
              </button>
            </div>
          ) : null}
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
            className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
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
                  className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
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
