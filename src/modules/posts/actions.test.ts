import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createPost as createPostAction,
  deletePost,
  deletePostTarget,
  editPublishedPost,
  unpublishPost,
} from "./actions";

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  postUpdate: vi.fn(),
  targetUpdate: vi.fn(),
  targetDelete: vi.fn(),
  targetDeleteMany: vi.fn(),
  postDelete: vi.fn(),
  postFindMany: vi.fn(),
  transaction: vi.fn(),
  discordDelete: vi.fn(),
  telegramDelete: vi.fn(),
  discordEdit: vi.fn(),
  twitterDelete: vi.fn(),
  twitterPublish: vi.fn(),
  getSocialAdapter: vi.fn(),
  deleteImageFromR2: vi.fn(),
  revalidatePath: vi.fn(),
  postCreate: vi.fn(),
  discordPublish: vi.fn(),
  isActivePostCategory: vi.fn(),
}));

// Adapters are mocked here; FACEIT has none yet, so the platform list is fixed to exercise REPLACE_ON_EDIT
vi.mock("@/config/platforms", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/config/platforms")>()),
  ACTIVE_PLATFORMS: ["DISCORD", "TELEGRAM", "TWITTER", "FACEIT"],
  isActivePostCategory: mocks.isActivePostCategory,
}));
vi.mock("@/config/env", () => ({
  env: { R2_PUBLIC_URL: "https://cdn.cscl.gg" },
}));
vi.mock("@/lib/db", () => ({
  db: {
    post: {
      create: mocks.postCreate,
      findUnique: mocks.findUnique,
      update: mocks.postUpdate,
      delete: mocks.postDelete,
      findMany: mocks.postFindMany,
    },
    postTarget: {
      update: mocks.targetUpdate,
      delete: mocks.targetDelete,
      deleteMany: mocks.targetDeleteMany,
    },
    $transaction: mocks.transaction,
  },
}));
vi.mock("@/services/social", () => ({
  getSocialAdapter: mocks.getSocialAdapter,
}));
vi.mock("@/services/storage/r2", () => ({
  uploadImageToR2: vi.fn(),
  deleteImageFromR2: mocks.deleteImageFromR2,
  extractR2ImageKey: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

const RESET_DATA = { status: "PENDING", externalId: null, publishedAt: null };

function createPost(status = "PUBLISHED") {
  return {
    id: "post-1",
    status,
    mediaUrls: ["https://cdn.cscl.gg/images/banner.png"],
    targets: [
      {
        id: "target-discord",
        platform: "DISCORD",
        channelKey: "announcements",
        externalId: "discord-1",
      },
      {
        id: "target-telegram",
        platform: "TELEGRAM",
        channelKey: "default",
        externalId: "42",
      },
    ],
  };
}

function expectPostStatus(status: "DRAFT" | "PARTIAL") {
  expect(mocks.postUpdate).toHaveBeenCalledWith({
    where: { id: "post-1" },
    data: { status },
  });
}

describe("unpublishPost", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.findUnique.mockResolvedValue(createPost());
    mocks.transaction.mockResolvedValue([]);
    mocks.discordDelete.mockResolvedValue(true);
    mocks.telegramDelete.mockResolvedValue(true);
    mocks.getSocialAdapter.mockImplementation((platform: string) => ({
      delete:
        platform === "DISCORD" ? mocks.discordDelete : mocks.telegramDelete,
    }));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("deletes external messages and returns the post to DRAFT", async () => {
    const result = await unpublishPost("post-1");

    expect(result).toEqual({ success: true, data: { id: "post-1" } });
    expect(mocks.discordDelete).toHaveBeenCalledWith(
      "discord-1",
      "announcements",
    );
    expect(mocks.telegramDelete).toHaveBeenCalledWith("42", "default");
    expect(mocks.targetUpdate).toHaveBeenCalledTimes(2);
    expect(mocks.targetUpdate).toHaveBeenCalledWith({
      where: { id: "target-discord" },
      data: RESET_DATA,
    });
    expectPostStatus("DRAFT");
    expect(mocks.deleteImageFromR2).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/posts/post-1");
  });

  it.each([
    {
      name: "the adapter returns false",
      fail: () => mocks.telegramDelete.mockResolvedValue(false),
    },
    {
      name: "the adapter throws",
      fail: () => mocks.telegramDelete.mockRejectedValue(new Error("offline")),
    },
    {
      name: "no adapter exists",
      fail: () =>
        mocks.getSocialAdapter.mockImplementation((platform: string) =>
          platform === "DISCORD" ? { delete: mocks.discordDelete } : null,
        ),
    },
  ])("keeps the externalId and sets PARTIAL when $name", async ({ fail }) => {
    fail();

    const result = await unpublishPost("post-1");

    expect(result).toEqual({
      success: false,
      error:
        "Could not delete from TELEGRAM. The post is now PARTIAL; try again.",
    });
    expect(mocks.targetUpdate).toHaveBeenCalledTimes(1);
    expect(mocks.targetUpdate).toHaveBeenCalledWith({
      where: { id: "target-discord" },
      data: RESET_DATA,
    });
    expectPostStatus("PARTIAL");
  });

  it.each([
    { name: "a blank ID", id: " ", post: createPost() },
    { name: "a missing post", id: "post-1", post: null },
    { name: "a draft post", id: "post-1", post: createPost("DRAFT") },
  ])("rejects $name without external calls", async ({ id, post }) => {
    mocks.findUnique.mockResolvedValue(post);

    const result = await unpublishPost(id);

    expect(result.success).toBe(false);
    expect(mocks.discordDelete).not.toHaveBeenCalled();
    expect(mocks.telegramDelete).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("returns a safe error when saving the result fails", async () => {
    mocks.transaction.mockRejectedValue(new Error("P2002 internal detail"));

    const result = await unpublishPost("post-1");

    expect(result).toEqual({
      success: false,
      error:
        "Failed to save the unpublish result. Run Unpublish to Draft again.",
    });
    expect(console.error).toHaveBeenCalled();
  });
});

describe("deletePost", () => {
  const fallbackHint =
    'Try again, or use "Remove from Hub only" if the post is already gone there.';

  beforeEach(() => {
    vi.resetAllMocks();
    const post = createPost();
    mocks.findUnique.mockResolvedValue({
      ...post,
      targets: [
        ...post.targets.map((target) => ({ ...target, status: "PUBLISHED" })),
        {
          id: "target-twitter",
          platform: "TWITTER",
          channelKey: "default",
          externalId: null,
          status: "FAILED",
        },
      ],
    });
    mocks.postFindMany.mockResolvedValue([]);
    mocks.transaction.mockResolvedValue([]);
    mocks.discordDelete.mockResolvedValue(true);
    mocks.telegramDelete.mockResolvedValue(true);
    mocks.getSocialAdapter.mockImplementation((platform: string) => ({
      delete:
        platform === "DISCORD" ? mocks.discordDelete : mocks.telegramDelete,
    }));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function expectKept(removedIds: string[]) {
    expect(mocks.targetDeleteMany).toHaveBeenCalledExactlyOnceWith({
      where: { id: { in: removedIds } },
    });
    expect(mocks.postUpdate).toHaveBeenCalledExactlyOnceWith({
      where: { id: "post-1" },
      data: { status: "PUBLISHED" },
    });
    expect(mocks.postDelete).not.toHaveBeenCalled();
    expect(mocks.deleteImageFromR2).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/posts/post-1");
  }

  it("deletes the post and its media when every external delete succeeds", async () => {
    const result = await deletePost("post-1");

    expect(result).toEqual({ success: true, data: { id: "post-1" } });
    expect(mocks.discordDelete).toHaveBeenCalledExactlyOnceWith(
      "discord-1",
      "announcements",
    );
    expect(mocks.telegramDelete).toHaveBeenCalledExactlyOnceWith(
      "42",
      "default",
    );
    expect(mocks.postDelete).toHaveBeenCalledExactlyOnceWith({
      where: { id: "post-1" },
    });
    expect(mocks.deleteImageFromR2).toHaveBeenCalledExactlyOnceWith(
      "https://cdn.cscl.gg/images/banner.png",
    );
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it.each([
    {
      name: "returns false",
      fail: () => mocks.discordDelete.mockResolvedValue(false),
    },
    {
      name: "throws",
      fail: () => mocks.discordDelete.mockRejectedValue(new Error("offline")),
    },
    {
      name: "is missing",
      fail: () =>
        mocks.getSocialAdapter.mockImplementation((platform: string) =>
          platform === "TELEGRAM" ? { delete: mocks.telegramDelete } : null,
        ),
    },
  ])(
    "keeps only the failed target when one adapter $name",
    async ({ fail }) => {
      fail();

      const result = await deletePost("post-1");

      expect(result).toEqual({
        success: false,
        error: `Could not delete from Discord. ${fallbackHint}`,
      });
      expect(mocks.telegramDelete).toHaveBeenCalledTimes(1);
      expectKept(["target-telegram", "target-twitter"]);
    },
  );

  it("keeps every published target when all external deletes fail", async () => {
    mocks.discordDelete.mockResolvedValue(false);
    mocks.telegramDelete.mockResolvedValue(false);

    const result = await deletePost("post-1");

    expect(result).toEqual({
      success: false,
      error: `Could not delete from Discord, Telegram. ${fallbackHint}`,
    });
    expectKept(["target-twitter"]);
  });

  it("returns a safe error when saving a partial result fails", async () => {
    mocks.telegramDelete.mockResolvedValue(false);
    mocks.transaction.mockRejectedValue(new Error("P2002 internal detail"));

    const result = await deletePost("post-1");

    expect(result).toEqual({
      success: false,
      error: "Failed to save the delete result. Run Delete Post again.",
    });
    expect(mocks.postDelete).not.toHaveBeenCalled();
  });
});

describe("deletePostTarget", () => {
  const input = { postId: "post-1", targetId: "target-telegram" };

  function mockPost(otherStatuses: string[], postStatus = "PUBLISHED") {
    mocks.findUnique.mockResolvedValue({
      id: "post-1",
      status: postStatus,
      targets: [
        {
          id: "target-telegram",
          platform: "TELEGRAM",
          channelKey: "default",
          externalId: "42",
          status: "PUBLISHED",
        },
        ...otherStatuses.map((status, index) => ({
          id: `target-other-${index}`,
          platform: index === 0 ? "DISCORD" : "TWITTER",
          channelKey: "default",
          externalId: status === "PUBLISHED" ? `other-${index}` : null,
          status,
        })),
      ],
    });
  }

  beforeEach(() => {
    vi.resetAllMocks();
    mockPost(["PUBLISHED"]);
    mocks.transaction.mockResolvedValue([]);
    mocks.getSocialAdapter.mockReturnValue({ delete: mocks.telegramDelete });
  });

  it.each([
    { others: ["PUBLISHED"], postStatus: "PARTIAL", expected: "PUBLISHED" },
    {
      others: ["PUBLISHED", "FAILED"],
      postStatus: "PARTIAL",
      expected: "PARTIAL",
    },
    { others: ["FAILED"], postStatus: "PARTIAL", expected: "FAILED" },
    { others: [], postStatus: "PUBLISHED", expected: "DRAFT" },
  ])(
    "removes only the Hub record and sets $expected when $others remain",
    async ({ others, postStatus, expected }) => {
      mockPost(others, postStatus);

      const result = await deletePostTarget({
        ...input,
        skipExternalDelete: true,
      });

      expect(result).toEqual({ success: true, data: { postId: "post-1" } });
      expect(mocks.getSocialAdapter).not.toHaveBeenCalled();
      expect(mocks.telegramDelete).not.toHaveBeenCalled();
      expect(mocks.targetDelete).toHaveBeenCalledExactlyOnceWith({
        where: { id: "target-telegram" },
      });
      expect(mocks.postUpdate).toHaveBeenCalledExactlyOnceWith({
        where: { id: "post-1" },
        data: { status: expected },
      });
      expect(mocks.transaction).toHaveBeenCalledTimes(1);
      expect(mocks.revalidatePath).toHaveBeenCalledWith("/");
      expect(mocks.revalidatePath).toHaveBeenCalledWith("/posts/post-1");
    },
  );

  it("deletes externally by default and keeps the target when that fails", async () => {
    mocks.telegramDelete.mockResolvedValue(false);

    const result = await deletePostTarget(input);

    expect(result).toEqual({
      success: false,
      error: "Failed to delete post from TELEGRAM.",
    });
    expect(mocks.telegramDelete).toHaveBeenCalledWith("42", "default");
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("rejects a target that does not belong to the post", async () => {
    const result = await deletePostTarget({
      ...input,
      targetId: "target-missing",
      skipExternalDelete: true,
    });

    expect(result).toEqual({
      success: false,
      error: "Post or target not found.",
    });
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});

describe("editPublishedPost", () => {
  const published = (platform: string, externalId: string) => ({
    id: `target-${platform}`,
    platform,
    channelKey: "default",
    content: "old",
    metadata: null,
    status: "PUBLISHED",
    externalId,
  });

  const edit = (recreate?: boolean, twitterContent = "new tweet") =>
    editPublishedPost({
      id: "post-1",
      title: "Title",
      category: "ANNOUNCEMENTS",
      isSponsored: true,
      hasMedia: false,
      targets: [
        { platform: "DISCORD", content: "new discord" },
        {
          platform: "TWITTER",
          content: twitterContent,
          ...(recreate === undefined ? {} : { recreate }),
        },
      ],
    });

  const editCategory = (category: "ANNOUNCEMENTS" | "CS2_NEWS") =>
    editPublishedPost({
      id: "post-1",
      title: "Title",
      category,
      hasMedia: false,
      targets: [
        { platform: "DISCORD", content: "old" },
        { platform: "TWITTER", content: "old" },
      ],
    });

  const twitterWrite = () =>
    mocks.targetUpdate.mock.calls.find(
      ([args]) => args.where.id === "target-TWITTER",
    )?.[0].data;

  beforeEach(() => {
    vi.resetAllMocks();
    mocks.findUnique.mockResolvedValue({
      id: "post-1",
      status: "PUBLISHED",
      category: "ANNOUNCEMENTS",
      mediaUrls: [],
      targets: [
        published("DISCORD", "discord-1"),
        published("TWITTER", "tweet-1"),
      ],
    });
    mocks.discordEdit.mockResolvedValue({ success: true });
    mocks.twitterDelete.mockResolvedValue(true);
    mocks.twitterPublish.mockResolvedValue({
      success: true,
      externalId: "tweet-2",
    });
    mocks.getSocialAdapter.mockImplementation((platform: string) =>
      platform === "DISCORD"
        ? { editStrategy: "NATIVE_EDIT", edit: mocks.discordEdit }
        : {
            editStrategy: "REPLACE_ON_EDIT",
            delete: mocks.twitterDelete,
            publish: mocks.twitterPublish,
          },
    );
    mocks.isActivePostCategory.mockReturnValue(true);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("saves a new category without touching the Discord channel", async () => {
    const result = await editCategory("CS2_NEWS");

    expect(result.success).toBe(true);
    expect(mocks.postUpdate).toHaveBeenCalledWith({
      where: { id: "post-1" },
      data: { title: "Title", category: "CS2_NEWS" },
    });
    expect(mocks.discordEdit).toHaveBeenCalledWith(
      "discord-1",
      expect.objectContaining({ channelKey: "default" }),
    );
  });

  it("rejects switching to an archived category", async () => {
    mocks.isActivePostCategory.mockReturnValue(false);

    const result = await editCategory("CS2_NEWS");

    expect(result).toEqual({
      success: false,
      error: "Selected category is archived.",
    });
    expect(mocks.discordEdit).not.toHaveBeenCalled();
    expect(mocks.postUpdate).not.toHaveBeenCalled();
  });

  it("keeps an unchanged category even when it is archived", async () => {
    mocks.isActivePostCategory.mockReturnValue(false);

    const result = await editCategory("ANNOUNCEMENTS");

    expect(result.success).toBe(true);
  });

  it("forwards isSponsored to adapter.edit, falling back to the saved value", async () => {
    await edit();
    expect(mocks.discordEdit).toHaveBeenLastCalledWith(
      "discord-1",
      expect.objectContaining({ isSponsored: true }),
    );

    mocks.findUnique.mockResolvedValue({
      id: "post-1",
      status: "PUBLISHED",
      category: "ANNOUNCEMENTS",
      isSponsored: true,
      mediaUrls: [],
      targets: [published("DISCORD", "discord-1")],
    });
    await editCategory("ANNOUNCEMENTS");
    expect(mocks.discordEdit).toHaveBeenLastCalledWith(
      "discord-1",
      expect.objectContaining({ isSponsored: true }),
    );
  });

  it.each([undefined, false])(
    "leaves a REPLACE_ON_EDIT target untouched when recreate is %s",
    async (recreate) => {
      const result = await edit(recreate, "x".repeat(400));

      expect(result.success).toBe(true);
      expect(mocks.discordEdit).toHaveBeenCalledWith(
        "discord-1",
        expect.objectContaining({ text: "new discord" }),
      );
      expect(mocks.twitterDelete).not.toHaveBeenCalled();
      expect(mocks.twitterPublish).not.toHaveBeenCalled();
      expect(twitterWrite()).toBeUndefined();
    },
  );

  it("deletes, republishes and saves the new externalId", async () => {
    const result = await edit(true);

    expect(result.success).toBe(true);
    expect(mocks.twitterDelete).toHaveBeenCalledWith("tweet-1", "default");
    expect(mocks.twitterDelete).toHaveBeenCalledBefore(mocks.twitterPublish);
    expect(twitterWrite()).toMatchObject({
      content: "new tweet",
      externalId: "tweet-2",
      publishedAt: expect.any(Date),
    });
  });

  it("does not republish when the delete fails", async () => {
    mocks.twitterDelete.mockResolvedValue(false);

    const result = await edit(true);

    expect(result.success).toBe(false);
    expect(mocks.twitterPublish).not.toHaveBeenCalled();
    expect(twitterWrite()).not.toHaveProperty("externalId");
    expect(twitterWrite()).not.toHaveProperty("content");
  });

  it.each([
    {
      name: "returns a failure",
      fail: () =>
        mocks.twitterPublish.mockResolvedValue({
          success: false,
          errorMessage: "quota",
        }),
    },
    {
      name: "throws",
      fail: () => mocks.twitterPublish.mockRejectedValue(new Error("offline")),
    },
  ])("marks the target FAILED when republishing $name", async ({ fail }) => {
    fail();

    const result = await edit(true);

    expect(result.success).toBe(false);
    expect(twitterWrite()).toMatchObject({
      status: "FAILED",
      externalId: null,
      publishedAt: null,
    });
    expect(mocks.postUpdate).toHaveBeenCalledWith({
      where: { id: "post-1" },
      data: {
        title: "Title",
        category: "ANNOUNCEMENTS",
        isSponsored: true,
        status: "PARTIAL",
      },
    });
  });

  it("saves the envelope when every target is skipped", async () => {
    mocks.findUnique.mockResolvedValue({
      id: "post-1",
      status: "PUBLISHED",
      category: "ANNOUNCEMENTS",
      mediaUrls: [],
      targets: [published("TWITTER", "tweet-1")],
    });

    const result = await editPublishedPost({
      id: "post-1",
      title: "Title",
      category: "ANNOUNCEMENTS",
      isSponsored: true,
      hasMedia: false,
      targets: [{ platform: "TWITTER", content: "old" }],
    });

    expect(result.success).toBe(true);
    expect(mocks.targetUpdate).not.toHaveBeenCalled();
    expect(mocks.postUpdate).toHaveBeenCalledWith({
      where: { id: "post-1" },
      data: { title: "Title", category: "ANNOUNCEMENTS", isSponsored: true },
    });
  });
});

describe("createPost", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.isActivePostCategory.mockReturnValue(true);
    mocks.postCreate.mockResolvedValue({
      id: "post-1",
      title: "Title",
      isSponsored: true,
      targets: [
        {
          id: "target-discord",
          platform: "DISCORD",
          channelKey: "announcements",
          content: "copy",
          metadata: null,
        },
      ],
    });
    mocks.discordPublish.mockResolvedValue({
      success: true,
      externalId: "discord-1",
    });
    mocks.getSocialAdapter.mockReturnValue({ publish: mocks.discordPublish });
  });

  it("forwards isSponsored to adapter.publish", async () => {
    const result = await createPostAction({
      title: "Title",
      category: "ANNOUNCEMENTS",
      isSponsored: true,
      targets: [
        { platform: "DISCORD", content: "copy", channelKey: "announcements" },
      ],
      mediaUrls: [],
      intent: "publish",
    });

    expect(result.success).toBe(true);
    expect(mocks.discordPublish).toHaveBeenCalledWith(
      expect.objectContaining({ isSponsored: true }),
    );
  });
});
