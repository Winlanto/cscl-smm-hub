"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";
import {
  ACTIVE_PLATFORMS,
  evaluatePlatformLimits,
  getEditStrategy,
  isActivePlatform,
  PLATFORM_REGISTRY,
} from "@/config/platforms";
import type { ActivePlatform } from "@/config/platforms";
import type { Platform } from "@/generated/prisma/enums";
import type { PostWithTargets } from "@/modules/posts/actions";
import {
  deletePost,
  deletePostTarget,
  editPublishedPost,
  getPresignedUploadUrl,
  unpublishPost,
  updateDraftPost,
} from "@/modules/posts/actions";
import { useBannerSelection } from "@/components/editor/use-banner-selection";
import { usePostEditorForm } from "@/components/editor/use-post-editor-form";
import PlatformEditorPane from "@/components/editor/platform-editor-pane";
import PlatformTabsBar from "@/components/editor/platform-tabs-bar";
import PostBannerField from "@/components/editor/post-banner-field";
import PostDetailsFields from "@/components/editor/post-details-fields";
import ErrorAlert from "@/components/editor/error-alert";
import TargetApiInspector from "@/components/editor/target-api-inspector";

// One error at a time, shown in the section that caused it; a new action replaces it
type EditorError = {
  zone: "form" | "delivery" | "danger";
  message: string;
};

type EditPostFormProps = {
  post: PostWithTargets;
};

export default function EditPostForm({ post }: EditPostFormProps) {
  const router = useRouter();
  const isBusyRef = useRef(false);
  const isDraft = post.status === "DRAFT";
  const initialTargetContents = post.targets.reduce<
    Partial<Record<ActivePlatform, string>>
  >((contents, target) => {
    if (isActivePlatform(target.platform)) {
      contents[target.platform] = target.content;
    }
    return contents;
  }, {});
  const initialEnabledPlatforms = ACTIVE_PLATFORMS.filter((platform) =>
    post.targets.some((target) => target.platform === platform),
  );
  const publishedPlatforms = ACTIVE_PLATFORMS.filter((platform) =>
    post.targets.some(
      (target) =>
        target.platform === platform && target.status === "PUBLISHED",
    ),
  );
  const initialDiscordTarget = post.targets.find(
    (target) => target.platform === "DISCORD",
  );
  const isLocked = !isDraft;
  const {
    form,
    title,
    category,
    isSponsored,
    enabledPlatforms: formEnabledPlatforms,
    targetContents,
    discordChannelKey,
    setCategory,
    setDiscordChannelKey,
    setTargetContent,
    setEnabledPlatform,
  } = usePostEditorForm({
    isLocked,
    initialValues: {
      title: post.title ?? "",
      category: post.category,
      isSponsored: post.isSponsored,
      enabledPlatforms: isDraft ? initialEnabledPlatforms : publishedPlatforms,
      targetContents: {
        DISCORD: initialTargetContents.DISCORD ?? "",
        TELEGRAM: initialTargetContents.TELEGRAM ?? "",
        SITE: initialTargetContents.SITE ?? "",
        TWITTER: initialTargetContents.TWITTER ?? "",
      },
      discordChannelKey: initialDiscordTarget?.channelKey ?? "announcements",
    },
  });
  // Published posts follow the saved targets, so platforms removed by the server turn off after a refresh
  const enabledPlatforms = isDraft ? formEnabledPlatforms : publishedPlatforms;
  const [selectedPlatform, setSelectedPlatform] = useState<ActivePlatform | null>(
    () =>
      (isDraft ? initialEnabledPlatforms[0] : publishedPlatforms[0]) ??
      initialEnabledPlatforms[0] ??
      ACTIVE_PLATFORMS[0] ??
      null,
  );
  const [bannerRemoved, setBannerRemoved] = useState(false);
  const [error, setError] = useState<EditorError | null>(null);
  const setFormError = (message: string | null) =>
    setError(message === null ? null : { zone: "form", message });
  const setDangerError = (message: string) =>
    setError({ zone: "danger", message });
  const [isBusy, setIsBusy] = useState(false);
  const [dangerAction, setDangerAction] = useState<
    "unpublish" | "delete" | null
  >(null);
  const [failedDeleteTargetIds, setFailedDeleteTargetIds] = useState<string[]>(
    [],
  );
  const [showPublishConfirmation, setShowPublishConfirmation] = useState(false);
  const [recreateByPlatform, setRecreateByPlatform] = useState<
    Partial<Record<ActivePlatform, boolean>>
  >({});
  const {
    file,
    previewUrl,
    clearSelectedFile,
    handleSelectedFile,
  } = useBannerSelection({ onError: setFormError });

  const activePlatform =
    selectedPlatform &&
    (enabledPlatforms.includes(selectedPlatform) ||
      (!isDraft && enabledPlatforms.length === 0))
      ? selectedPlatform
      : (enabledPlatforms[0] ?? null);
  const savedBannerUrl = bannerRemoved ? null : (post.mediaUrls[0] ?? null);
  const hasMedia = file !== null || savedBannerUrl !== null;
  const limitsByPlatform = new Map(
    ACTIVE_PLATFORMS.map((platform) => [
      platform,
      evaluatePlatformLimits({
        platform,
        text: targetContents?.[platform] ?? "",
        title,
        hasMedia,
      }),
    ]),
  );
  const trimmedTitle = title.trim();
  const platformsToSave = isDraft ? enabledPlatforms : publishedPlatforms;
  // A published REPLACE_ON_EDIT target is only sent when "Recreate post" is checked
  const isSkippedOnSave = (platform: ActivePlatform) =>
    !isDraft &&
    getEditStrategy(platform) === "REPLACE_ON_EDIT" &&
    !recreateByPlatform[platform];
  const allTargetsValid = platformsToSave.every((platform) => {
    const content = (targetContents?.[platform] ?? "").trim();
    const limits = limitsByPlatform.get(platform);
    return (
      content.length > 0 &&
      (isSkippedOnSave(platform) || limits?.isValid === true)
    );
  });
  const hasUnsupportedPublishedTarget =
    !isDraft &&
    post.targets.some(
      (target) =>
        target.status === "PUBLISHED" &&
        !isActivePlatform(target.platform),
    );
  const canSave =
    trimmedTitle.length > 0 &&
    trimmedTitle.length <= 100 &&
    allTargetsValid &&
    (isDraft ||
      (publishedPlatforms.length > 0 && !hasUnsupportedPublishedTarget));
  const activeLimits = activePlatform
    ? limitsByPlatform.get(activePlatform)
    : undefined;
  const activeTarget = activePlatform
    ? post.targets.find((target) => target.platform === activePlatform)
    : undefined;
  const isActiveEditable =
    isDraft ||
    (activePlatform !== null &&
      activeTarget?.status === "PUBLISHED" &&
      publishedPlatforms.includes(activePlatform));

  const savePost = async (intent: "draft" | "publish" = "draft") => {
    if (!canSave || isBusyRef.current) return;
    if (intent === "publish" && enabledPlatforms.length === 0) return;

    isBusyRef.current = true;
    setError(null);
    setIsBusy(true);
    setShowPublishConfirmation(false);

    try {
      let mediaUrls = savedBannerUrl ? [savedBannerUrl] : [];
      if (file) {
        const uploadResult = await getPresignedUploadUrl({
          contentType: file.type,
          contentLength: file.size,
        });
        if (!uploadResult.success) {
          setFormError(uploadResult.error);
          return;
        }

        const uploadResponse = await fetch(uploadResult.data.putUrl, {
          method: "PUT",
          headers: { "Content-Type": file.type },
          body: file,
          signal: AbortSignal.timeout(10000),
        });
        if (!uploadResponse.ok) {
          setFormError("Image upload failed. Please try again.");
          return;
        }
        mediaUrls = [uploadResult.data.publicUrl];
      }

      const result = isDraft
        ? await updateDraftPost({
            id: post.id,
            title: trimmedTitle,
            category,
            isSponsored,
            targets: enabledPlatforms.map((platform) => ({
              platform,
              content: (targetContents?.[platform] ?? "").trim(),
              channelKey:
                platform === "DISCORD" ? discordChannelKey : "default",
            })),
            mediaUrls,
            intent,
          })
        : await editPublishedPost({
            id: post.id,
            title: trimmedTitle,
            category,
            isSponsored,
            hasMedia,
            targets: publishedPlatforms.map((platform) => ({
              platform,
              content: (targetContents?.[platform] ?? "").trim(),
              recreate: recreateByPlatform[platform] ?? false,
              ...(platform === "DISCORD" &&
              initialDiscordTarget?.channelKey !== undefined
                ? { channelKey: initialDiscordTarget.channelKey }
                : {}),
            })),
          });

      if (!result.success) {
        setFormError(result.error);
        // A failed edit can still change target statuses and IDs
        if (!isDraft) router.refresh();
        return;
      }
      router.refresh();
    } catch {
      setFormError(
        file
          ? "Image upload or post update failed. Check your connection and try again."
          : "Post update failed. Check your connection and try again.",
      );
    } finally {
      // Recreating is opt-in for every save
      setRecreateByPlatform({});
      isBusyRef.current = false;
      setIsBusy(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void savePost();
  };

  const togglePlatform = (
    platform: ActivePlatform,
    isEnabled: boolean,
  ) => {
    if (!isDraft) return;
    setEnabledPlatform(platform, isEnabled);
    if (isEnabled) {
      setSelectedPlatform(platform);
    } else if (selectedPlatform === platform) {
      setSelectedPlatform(
        ACTIVE_PLATFORMS.find(
          (candidate) =>
            candidate !== platform && enabledPlatforms.includes(candidate),
        ) ?? null,
      );
    }
  };

  const handleDeleteTarget = async (
    targetId: string,
    platform: Platform,
    isPublished: boolean,
    skipExternalDelete = false,
  ) => {
    const platformLabel = PLATFORM_REGISTRY[platform].label;
    const confirmation = skipExternalDelete
      ? `Remove this post from the Hub only? Nothing will be deleted on ${platformLabel}, so the post may still be live there and the Hub will no longer be able to edit or delete it.`
      : isPublished
        ? `Delete this post from ${platformLabel}? This cannot be undone.`
        : `Remove the ${platformLabel} platform from this post?`;
    if (!window.confirm(confirmation) || isBusyRef.current) return;

    // The delivery error slot is shared by all platform cards, so name the platform
    const setDeliveryError = (message: string) =>
      setError({ zone: "delivery", message: `${platformLabel}: ${message}` });
    isBusyRef.current = true;
    setError(null);
    setIsBusy(true);
    try {
      const result = await deletePostTarget({
        postId: post.id,
        targetId,
        skipExternalDelete,
      });
      if (!result.success) {
        setDeliveryError(result.error);
        if (isPublished) {
          setFailedDeleteTargetIds((current) =>
            current.includes(targetId) ? current : [...current, targetId],
          );
        }
        return;
      }
      if (isActivePlatform(platform)) {
        const remainingPlatforms = enabledPlatforms.filter(
          (candidate) => candidate !== platform,
        );
        form.setValue("enabledPlatforms", remainingPlatforms, {
          shouldDirty: true,
        });
        setSelectedPlatform((current) =>
          current === platform ? (remainingPlatforms[0] ?? null) : current,
        );
      }
      if (isActivePlatform(platform)) {
        form.setValue(`targetContents.${platform}`, "", {
          shouldDirty: true,
        });
      }
      router.refresh();
    } catch {
      setDeliveryError(
        "Could not remove this platform. Check your connection and try again.",
      );
    } finally {
      isBusyRef.current = false;
      setIsBusy(false);
    }
  };

  // Targets that were removed are no longer PUBLISHED after the refresh, so only the failed ones show the fallback
  const revealHubOnlyRemoval = () => {
    setFailedDeleteTargetIds(
      post.targets
        .filter((target) => target.status === "PUBLISHED")
        .map((target) => target.id),
    );
  };

  const handleDeletePost = async () => {
    if (
      !window.confirm(
        "Delete this post and remove its published platform messages? This cannot be undone.",
      ) ||
      isBusyRef.current
    ) {
      return;
    }

    isBusyRef.current = true;
    setError(null);
    setIsBusy(true);
    setDangerAction("delete");
    try {
      const result = await deletePost(post.id);
      if (!result.success) {
        setDangerError(result.error);
        revealHubOnlyRemoval();
        router.refresh();
        return;
      }
      router.push("/posts");
      router.refresh();
    } catch {
      setDangerError(
        "Could not delete this post. Check your connection and try again.",
      );
    } finally {
      isBusyRef.current = false;
      setIsBusy(false);
      setDangerAction(null);
    }
  };

  const handleUnpublish = async () => {
    if (
      !window.confirm(
        "Remove this post's published platform messages and return it to draft?",
      ) ||
      isBusyRef.current
    ) {
      return;
    }

    isBusyRef.current = true;
    setError(null);
    setIsBusy(true);
    setDangerAction("unpublish");
    try {
      const result = await unpublishPost(post.id);
      if (!result.success) {
        setDangerError(result.error);
        revealHubOnlyRemoval();
      }
      router.refresh();
    } catch {
      setDangerError(
        "Could not unpublish this post. Check your connection and try again.",
      );
    } finally {
      isBusyRef.current = false;
      setIsBusy(false);
      setDangerAction(null);
    }
  };

  return (
    <div className="flex w-full min-w-0 max-w-full flex-col gap-6">
      <form
        onSubmit={handleSubmit}
        className="flex w-full min-w-0 max-w-full flex-col gap-5 rounded-xl border border-border bg-surface p-4 sm:p-6"
      >
        <fieldset
          disabled={isBusy}
          className="flex w-full min-w-0 max-w-full flex-col gap-5 border-0 p-0"
        >
          <div>
            <h2 className="text-lg font-semibold text-foreground">
              Post Content
            </h2>
            <p className="mt-1 text-sm text-muted">
              {isDraft
                ? "Edit the draft, then save it or publish it to the enabled platforms."
                : "Banner, Discord channel and platform toggles are locked after a post leaves DRAFT. PUBLISHED platform content can be updated in place; remove a platform using its action in Platform Delivery."}
            </p>
          </div>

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
            isSubmitting={isBusy}
          />

          <div className="flex min-w-0 flex-col gap-3">
            <PlatformTabsBar
              enabledPlatforms={enabledPlatforms}
              selectedPlatform={activePlatform}
              limitsByPlatform={limitsByPlatform}
              onPlatformToggle={togglePlatform}
              onPlatformSelect={setSelectedPlatform}
              locked={
                isDraft
                  ? undefined
                  : Object.fromEntries(
                      ACTIVE_PLATFORMS.map((platform) => [platform, true]),
                    )
              }
              statuses={Object.fromEntries(
                post.targets
                  .filter((target) => isActivePlatform(target.platform))
                  .map((target) => [target.platform, target.status]),
              )}
            />
            <PlatformEditorPane
              activePlatform={activePlatform}
              title={title}
              content={
                activePlatform ? targetContents?.[activePlatform] ?? "" : ""
              }
              limits={activeLimits}
              readOnly={!isActiveEditable}
              onContentChange={(platform, content) => {
                if (isActivePlatform(platform)) {
                  setTargetContent(platform, content);
                }
              }}
              category={category}
              isSponsored={isSponsored}
              discordChannelKey={discordChannelKey}
              onDiscordChannelChange={setDiscordChannelKey}
              isLocked={isLocked}
              isSubmitting={isBusy}
              recreate={
                activePlatform
                  ? (recreateByPlatform[activePlatform] ?? false)
                  : false
              }
              onRecreateChange={
                !isDraft &&
                activePlatform &&
                activeTarget?.status === "PUBLISHED" &&
                getEditStrategy(activePlatform) === "REPLACE_ON_EDIT"
                  ? (recreate) => {
                      setRecreateByPlatform((current) => ({
                        ...current,
                        [activePlatform]: recreate,
                      }));
                    }
                  : undefined
              }
            />
            {!isDraft && hasUnsupportedPublishedTarget ? (
              <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning">
                This post has a published platform that is not currently
                editable from the active platform tabs.
              </p>
            ) : null}
          </div>

          <PostBannerField
            file={file}
            previewUrl={previewUrl}
            isSubmitting={isBusy}
            existingBannerUrl={savedBannerUrl}
            readOnly={!isDraft}
            onFileSelected={(selectedFile) => {
              void handleSelectedFile(selectedFile);
            }}
            onRemove={() => {
              clearSelectedFile();
              setBannerRemoved(true);
              setError(null);
            }}
          />

          {error?.zone === "form" ? (
            <ErrorAlert message={error.message} />
          ) : null}
          <div className="flex flex-col justify-end gap-3 border-t border-border pt-5 sm:flex-row">
            {isDraft ? (
              <>
                <button
                  type="submit"
                  disabled={!canSave || isBusy}
                  className="w-full rounded-md border border-border px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-border/50 sm:w-auto disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isBusy ? "Saving..." : "Save Draft"}
                </button>
                <button
                  type="button"
                  disabled={!canSave || enabledPlatforms.length === 0 || isBusy}
                  onClick={() => setShowPublishConfirmation(true)}
                  className="w-full rounded-md bg-primary px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-primary-hover sm:w-auto disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Publish Now
                </button>
              </>
            ) : (
              <button
                type="submit"
                disabled={!canSave || isBusy}
                className="w-full rounded-md bg-primary px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-primary-hover sm:w-auto disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isBusy ? "Saving..." : "Save Changes"}
              </button>
            )}
          </div>
        </fieldset>
      </form>

      {showPublishConfirmation ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-publish-confirmation-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-border bg-surface p-6 shadow-xl">
            <h2
              id="edit-publish-confirmation-title"
              className="text-lg font-semibold text-foreground"
            >
              Publish this post now?
            </h2>
            <p className="mt-2 text-sm text-muted">
              This will immediately send the post to every enabled platform.
            </p>
            {/* Text-only posts are valid, but a forgotten banner is easy to miss: warn without adding a step. */}
            {!hasMedia ? (
              <p className="mt-3 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning">
                No banner attached — publish text-only?
              </p>
            ) : null}
            <div className="mt-6 flex flex-col-reverse justify-end gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => setShowPublishConfirmation(false)}
                className="w-full rounded-md border border-border px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-border/50 sm:w-auto"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!canSave || enabledPlatforms.length === 0 || isBusy}
                onClick={() => {
                  void savePost("publish");
                }}
                className="w-full rounded-md bg-primary px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-primary-hover sm:w-auto disabled:cursor-not-allowed disabled:opacity-60"
              >
                Confirm Publish
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {post.status !== "DRAFT" ? (
        <section className="flex min-w-0 flex-col gap-5 rounded-xl border border-border bg-surface p-4 sm:p-6">
          <div>
            <h2 className="text-lg font-semibold text-foreground">
              Platform Delivery
            </h2>
            <p className="mt-1 text-sm text-muted">
              Delivery status, platform identifiers, timestamps, and raw API
              responses.
            </p>
          </div>
          {error?.zone === "delivery" ? (
            <ErrorAlert message={error.message} />
          ) : null}
          <TargetApiInspector
            targets={post.targets}
            isBusy={isBusy}
            onDeletePlatform={(target) => {
              void handleDeleteTarget(
                target.id,
                target.platform,
                target.status === "PUBLISHED",
              );
            }}
            failedDeleteTargetIds={failedDeleteTargetIds}
            onRemoveFromHub={(target) => {
              void handleDeleteTarget(target.id, target.platform, true, true);
            }}
          />
        </section>
      ) : null}
      <section className="flex min-w-0 flex-col gap-5 rounded-xl border border-danger/40 bg-surface p-4 sm:p-6">
        <div>
          <h2 className="text-lg font-semibold text-danger">Danger Zone</h2>
          <p className="mt-1 text-sm text-muted">
            These actions remove content and ask for confirmation first.
          </p>
        </div>
        {error?.zone === "danger" ? (
          <ErrorAlert message={error.message} />
        ) : null}
        <div className="divide-y divide-danger/40 border-t border-danger/40">
          {isDraft ? null : (
            <div className="flex flex-col gap-3 py-4 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  Unpublish to draft
                </h3>
                <p className="mt-1 text-sm text-muted">
                  Remove the platform messages but keep this post and its banner
                  as a draft.
                </p>
              </div>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  void handleUnpublish();
                }}
                className="shrink-0 rounded-md border border-warning/40 px-4 py-2 text-sm font-semibold text-warning transition-colors hover:bg-warning/10 disabled:cursor-not-allowed disabled:opacity-60 sm:w-44"
              >
                {dangerAction === "unpublish"
                  ? "Unpublishing..."
                  : "Unpublish to Draft"}
              </button>
            </div>
          )}
          <div className="flex flex-col gap-3 py-4 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                Delete this post
              </h3>
              <p className="mt-1 text-sm text-muted">
                Permanently remove the post, its published platform messages and
                any unreferenced R2 media.
              </p>
            </div>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                void handleDeletePost();
              }}
              className="shrink-0 rounded-md border border-danger/40 px-4 py-2 text-sm font-semibold text-danger transition-colors hover:bg-danger/10 disabled:cursor-not-allowed disabled:opacity-60 sm:w-44"
            >
              {dangerAction === "delete" ? "Deleting..." : "Delete Post"}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
