"use client";

import { useRef } from "react";
import { useForm, useWatch } from "react-hook-form";
import type { PostCategory } from "@/generated/prisma/enums";
import {
  ACTIVE_PLATFORMS,
  getDefaultDiscordChannelKey,
  getDiscordChannelByKey,
  isActiveDiscordChannelKey,
  type ActivePlatform,
} from "@/config/platforms";

export type PostEditorFormValues = {
  title: string;
  category: PostCategory;
  isSponsored: boolean;
  enabledPlatforms: ActivePlatform[];
  targetContents: Record<ActivePlatform, string>;
  discordChannelKey: string;
};

type UsePostEditorFormOptions = {
  initialValues?: Partial<PostEditorFormValues>;
  isLocked?: boolean;
};

export function usePostEditorForm({
  initialValues,
  isLocked = false,
}: UsePostEditorFormOptions = {}) {
  const initialChannelKey = initialValues?.discordChannelKey;
  const initialCategory = initialValues?.category ?? "ANNOUNCEMENTS";
  const defaultChannelKey = getDefaultDiscordChannelKey(initialCategory);
  const normalizedChannelKey = isLocked
    ? (initialChannelKey ?? "default")
    : initialChannelKey !== undefined &&
        initialChannelKey !== "default" &&
        isActiveDiscordChannelKey(initialChannelKey)
      ? initialChannelKey
      : defaultChannelKey;
  const hasManualDiscordChannelRef = useRef(
    !isLocked &&
      initialChannelKey !== undefined &&
      initialChannelKey !== "default" &&
      isActiveDiscordChannelKey(initialChannelKey) &&
      initialChannelKey !== defaultChannelKey,
  );

  const form = useForm<PostEditorFormValues>({
    defaultValues: {
      title: initialValues?.title ?? "",
      category: initialValues?.category ?? "ANNOUNCEMENTS",
      isSponsored: initialValues?.isSponsored ?? false,
      enabledPlatforms: initialValues?.enabledPlatforms
        ? [...initialValues.enabledPlatforms]
        : [...ACTIVE_PLATFORMS],
      targetContents: {
        DISCORD: initialValues?.targetContents?.DISCORD ?? "",
        TELEGRAM: initialValues?.targetContents?.TELEGRAM ?? "",
        SITE: initialValues?.targetContents?.SITE ?? "",
        TWITTER: initialValues?.targetContents?.TWITTER ?? "",
      },
      discordChannelKey: normalizedChannelKey,
    },
  });

  const title = useWatch({ control: form.control, name: "title" });
  const category = useWatch({ control: form.control, name: "category" });
  const isSponsored = useWatch({
    control: form.control,
    name: "isSponsored",
  });
  const enabledPlatforms = useWatch({
    control: form.control,
    name: "enabledPlatforms",
  });
  const targetContents = useWatch({
    control: form.control,
    name: "targetContents",
  });
  const discordChannelKey = useWatch({
    control: form.control,
    name: "discordChannelKey",
  });

  const setCategory = (nextCategory: PostCategory) => {
    form.setValue("category", nextCategory, { shouldDirty: true });
    // The channel of a published message cannot move, whatever the category
    if (!isLocked && !hasManualDiscordChannelRef.current) {
      form.setValue(
        "discordChannelKey",
        getDefaultDiscordChannelKey(nextCategory),
        { shouldDirty: true },
      );
    }
  };

  const setDiscordChannelKey = (nextKey: string) => {
    if (isLocked) return;
    hasManualDiscordChannelRef.current =
      isActiveDiscordChannelKey(nextKey) &&
      nextKey !== getDefaultDiscordChannelKey(form.getValues("category"));
    form.setValue("discordChannelKey", nextKey, { shouldDirty: true });
    const channel = getDiscordChannelByKey(nextKey);
    if (channel?.isSponsored) {
      form.setValue("isSponsored", true, { shouldDirty: true });
    }
  };

  const setTargetContent = (platform: ActivePlatform, content: string) => {
    form.setValue(`targetContents.${platform}`, content, {
      shouldDirty: true,
    });
  };

  const setEnabledPlatform = (platform: ActivePlatform, isEnabled: boolean) => {
    const current = form.getValues("enabledPlatforms");
    form.setValue(
      "enabledPlatforms",
      ACTIVE_PLATFORMS.filter((candidate) =>
        candidate === platform ? isEnabled : current.includes(candidate),
      ),
      { shouldDirty: true },
    );
  };

  return {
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
  };
}
