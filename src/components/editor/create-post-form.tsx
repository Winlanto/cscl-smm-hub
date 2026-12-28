"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";
import {
  ACTIVE_PLATFORMS,
  evaluatePlatformLimits,
  isActivePlatform,
} from "@/config/platforms";
import { createPost, getPresignedUploadUrl } from "@/modules/posts/actions";
import type { SubmitIntent } from "@/modules/posts/schema";
import { useBannerSelection } from "@/components/editor/use-banner-selection";
import { usePostEditorForm } from "@/components/editor/use-post-editor-form";
import PlatformEditorPane from "@/components/editor/platform-editor-pane";
import PlatformTabsBar from "@/components/editor/platform-tabs-bar";
import PostBannerField from "@/components/editor/post-banner-field";
import PostDetailsFields from "@/components/editor/post-details-fields";
import PostSubmitControls from "@/components/editor/post-submit-controls";

export default function CreatePostForm() {
  const router = useRouter();
  const isSubmittingRef = useRef(false);
  const [selectedPlatform, setSelectedPlatform] = useState<
    (typeof ACTIVE_PLATFORMS)[number] | null
  >(() => ACTIVE_PLATFORMS[0] ?? null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittingIntent, setSubmittingIntent] = useState<SubmitIntent | null>(
    null,
  );
  const [showPublishConfirmation, setShowPublishConfirmation] = useState(false);
  const {
    form,
    title,
    category,
    isSponsored,
    enabledPlatforms,
    targetContents,
    discordChannelKey,
    setCategory,
    setDiscordChannelKey,
    setTargetContent,
    setEnabledPlatform,
  } = usePostEditorForm();
  const {
    file,
    previewUrl,
    clearSelectedFile,
    handleSelectedFile,
  } = useBannerSelection({ onError: setError });

  const limitsByPlatform = new Map(
    ACTIVE_PLATFORMS.map((platform) => [
      platform,
      evaluatePlatformLimits({
        platform,
        text: targetContents?.[platform] ?? "",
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
      const content = targetContents?.[platform] ?? "";
      const limits = limitsByPlatform.get(platform);
      return content.trim().length > 0 && limits?.isValid === true;
    });
  const canPublish = canSaveDraft && enabledPlatforms.length >= 1;
  const activePlatform =
    selectedPlatform && enabledPlatforms.includes(selectedPlatform)
      ? selectedPlatform
      : (enabledPlatforms[0] ?? null);
  const activeLimits = activePlatform
    ? evaluatePlatformLimits({
        platform: activePlatform,
        text: targetContents?.[activePlatform] ?? "",
        title,
        hasMedia: file !== null,
      })
    : undefined;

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
        isSponsored,
        targets: enabledPlatforms.map((platform) => ({
          platform,
          content: (targetContents?.[platform] ?? "").trim(),
          channelKey: platform === "DISCORD" ? discordChannelKey : "default",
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
    setEnabledPlatform(platform, isEnabled);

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

        <PostDetailsFields
          title={title}
          category={category}
          isSponsored={isSponsored}
          onTitleChange={(nextTitle) => {
            form.setValue("title", nextTitle, { shouldDirty: true });
          }}
          onCategoryChange={setCategory}
          onSponsoredChange={(nextValue) => {
            form.setValue("isSponsored", nextValue, { shouldDirty: true });
          }}
          isSubmitting={isSubmitting}
        />

        <div className="flex flex-col gap-3">
          <PlatformTabsBar
            enabledPlatforms={enabledPlatforms}
            selectedPlatform={activePlatform}
            limitsByPlatform={limitsByPlatform}
            onPlatformToggle={togglePlatform}
            onPlatformSelect={setSelectedPlatform}
          />
          <PlatformEditorPane
            activePlatform={activePlatform}
            title={title}
            content={activePlatform ? targetContents?.[activePlatform] ?? "" : ""}
            limits={activeLimits}
            onContentChange={(platform, content) => {
              if (isActivePlatform(platform)) {
                setTargetContent(platform, content);
              }
            }}
            category={category}
            isSponsored={isSponsored}
            discordChannelKey={discordChannelKey}
            onDiscordChannelChange={setDiscordChannelKey}
            isSubmitting={isSubmitting}
          />
        </div>

        <PostBannerField
          file={file}
          previewUrl={previewUrl}
          isSubmitting={isSubmitting}
          onFileSelected={(selectedFile) => {
            void handleSelectedFile(selectedFile);
          }}
          onRemove={() => {
            clearSelectedFile();
            setError(null);
          }}
        />

        <PostSubmitControls
          canSaveDraft={canSaveDraft}
          canPublish={canPublish}
          hasBanner={file !== null}
          isSubmitting={isSubmitting}
          submittingIntent={submittingIntent}
          showPublishConfirmation={showPublishConfirmation}
          onShowPublishConfirmationChange={setShowPublishConfirmation}
          onConfirmPublish={() => {
            void submitPost("publish");
          }}
        />
      </fieldset>
    </form>
  );
}
