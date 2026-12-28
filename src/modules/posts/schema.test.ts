import { describe, expect, it } from "vitest";
import { evaluatePlatformLimits } from "@/config/platforms";
import {
  createPostSchema,
  deletePostTargetSchema,
  editPublishedPostSchema,
  isAllowedR2MediaUrl,
  updateDraftPostSchema,
} from "./schema";

// Test constants for R2 URL and valid UUIDs
const TEST_R2_URL = "https://pub-test.r2.dev";
const VALID_UUID = "550e8400-e29b-41d4-a716-446655440000";
const VALID_PNG = `${TEST_R2_URL}/images/${VALID_UUID}.png`;
const VALID_JPG = `${TEST_R2_URL}/images/${VALID_UUID}.jpg`;

// isAllowedR2MediaUrl tests. The function should allow valid R2 UUID .png and .jpg URLs, and reject foreign domains, ../ traversal, non-UUID names, and webp.
describe("isAllowedR2MediaUrl", () => {
  it("allows valid R2 UUID .png and .jpg URLs", () => {
    expect(isAllowedR2MediaUrl(VALID_PNG, TEST_R2_URL)).toBe(true);
    expect(isAllowedR2MediaUrl(VALID_JPG, `${TEST_R2_URL}/`)).toBe(true);
  });
  it("rejects foreign domains, ../ traversal, non-UUID names, and webp and http", () => {
    expect(
      isAllowedR2MediaUrl(
        `http://pub-test.r2.dev/images/${VALID_UUID}.png`,
        "http://pub-test.r2.dev",
      ),
    ).toBe(false);
    expect(
      isAllowedR2MediaUrl(
        `https://evil.com/images/${VALID_UUID}.png`,
        TEST_R2_URL,
      ),
    ).toBe(false);
    expect(
      isAllowedR2MediaUrl(
        `${TEST_R2_URL}/images/../${VALID_UUID}.png`,
        TEST_R2_URL,
      ),
    ).toBe(false);
    expect(
      isAllowedR2MediaUrl(`${TEST_R2_URL}/images/banner.png`, TEST_R2_URL),
    ).toBe(false);
    expect(
      isAllowedR2MediaUrl(
        `${TEST_R2_URL}/images/${VALID_UUID}.webp`,
        TEST_R2_URL,
      ),
    ).toBe(false);
  });
});

describe("createPostSchema", () => {
  const schema = createPostSchema(TEST_R2_URL);

  it("defaults isSponsored to false and Telegram channelKey to default", () => {
    const parsed = schema.safeParse({
      title: "Telegram update",
      category: "ANNOUNCEMENTS",
      targets: [{ platform: "TELEGRAM", content: "Hello" }],
      mediaUrls: [],
      intent: "draft",
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.isSponsored).toBe(false);
      expect(parsed.data.targets[0]?.channelKey).toBe("default");
    }
  });

  it("preserves isSponsored boolean handling", () => {
    const parsed = schema.safeParse({
      title: "Partner update",
      category: "ANNOUNCEMENTS",
      isSponsored: true,
      targets: [],
      mediaUrls: [],
      intent: "draft",
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.isSponsored).toBe(true);
  });

  it("allows cross-category active Discord channels", () => {
    expect(
      schema.safeParse({
        title: "Standings",
        category: "STANDINGS",
        targets: [
          {
            platform: "DISCORD",
            content: "Table",
            channelKey: "announcements",
          },
        ],
        mediaUrls: [],
        intent: "draft",
      }).success,
    ).toBe(true);
    expect(
      schema.safeParse({
        title: "Partner",
        category: "ANNOUNCEMENTS",
        isSponsored: true,
        targets: [
          {
            platform: "DISCORD",
            content: "News",
            channelKey: "esea-latest-news",
          },
        ],
        mediaUrls: [],
        intent: "draft",
      }).success,
    ).toBe(true);
  });

  it("rejects archived and unknown Discord channel keys", () => {
    expect(
      schema.safeParse({
        title: "Archived",
        category: "STANDINGS",
        targets: [
          {
            platform: "DISCORD",
            content: "Table",
            channelKey: "league-standings",
          },
        ],
        mediaUrls: [],
        intent: "draft",
      }).success,
    ).toBe(false);
    expect(
      schema.safeParse({
        title: "Unknown",
        category: "ANNOUNCEMENTS",
        targets: [
          {
            platform: "DISCORD",
            content: "News",
            channelKey: "unknown-channel",
          },
        ],
        mediaUrls: [],
        intent: "draft",
      }).success,
    ).toBe(false);
  });

  it("accepts a draft with no targets", () => {
    const parsed = schema.safeParse({
      title: "  Season 7 Open  ",
      category: "ANNOUNCEMENTS",
      targets: [],
      mediaUrls: [],
      intent: "draft",
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.title).toBe("Season 7 Open");
      expect(parsed.data.intent).toBe("draft");
      expect(parsed.data.targets).toEqual([]);
    }
  });

  it("rejects publishing with no targets", () => {
    expect(
      schema.safeParse({
        title: "Week 2",
        category: "ANNOUNCEMENTS",
        targets: [],
        mediaUrls: [],
        intent: "publish",
      }).success,
    ).toBe(false);
  });

  it("accepts publishing with one Discord target", () => {
    const parsed = schema.safeParse({
      title: "  Season 7 Open  ",
      category: "ANNOUNCEMENTS",
      targets: [{ platform: "DISCORD", content: "  Registration is open  ", channelKey: "announcements" }],
      mediaUrls: [],
      intent: "publish",
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.intent).toBe("publish");
      expect(parsed.data.targets).toHaveLength(1);
      expect(parsed.data.targets[0]?.content).toBe("Registration is open");
    }
  });

  it("rejects duplicate Discord targets", () => {
    const parsed = schema.safeParse({
      title: "Season 7 Open",
      category: "ANNOUNCEMENTS",
      targets: [
        { platform: "DISCORD", content: "Registration is open" },
        { platform: "DISCORD", content: "Registration closes Friday" },
      ],
      mediaUrls: [],
      intent: "draft",
    });

    expect(parsed.success).toBe(false);
  });

  it("rejects Discord content whose title-formatted text exceeds 2000 characters", () => {
    const parsed = schema.safeParse({
      title: "Long Post",
      category: "ANNOUNCEMENTS",
      targets: [{ platform: "DISCORD", content: "a".repeat(2000), channelKey: "announcements" }],
      mediaUrls: [],
      intent: "draft",
    });

    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(
        parsed.error.issues.some((issue) =>
          issue.message.includes("character limit exceeded"),
        ),
      ).toBe(true);
    }
  });

  it("rejects invalid R2 media URLs", () => {
    expect(
      schema.safeParse({
        title: "Week 2",
        category: "STANDINGS",
        targets: [],
        mediaUrls: [`https://evil.com/images/${VALID_UUID}.png`],
        intent: "draft",
      }).success,
    ).toBe(false);
  });

  it("rejects blank titles and more than one image", () => {
    expect(
      schema.safeParse({
        title: "   ",
        category: "ANNOUNCEMENTS",
        targets: [],
        mediaUrls: [],
        intent: "draft",
      }).success,
    ).toBe(false);
    expect(
      schema.safeParse({
        title: "Week 2",
        category: "STANDINGS",
        targets: [{ platform: "DISCORD", content: "Table", channelKey: "announcements" }],
        mediaUrls: [VALID_PNG],
        intent: "draft",
      }).success,
    ).toBe(true);
    expect(
      schema.safeParse({
        title: "Week 2",
        category: "STANDINGS",
        targets: [{ platform: "DISCORD", content: "Table", channelKey: "announcements" }],
        mediaUrls: [VALID_PNG, VALID_JPG],
        intent: "draft",
      }).success,
    ).toBe(false);
  });
});

describe("updateDraftPostSchema", () => {
  const schema = updateDraftPostSchema(TEST_R2_URL);

  it("defaults isSponsored and rejects archived Discord channels", () => {
    const sponsored = schema.safeParse({
      id: VALID_UUID,
      title: "Sponsored",
      category: "ANNOUNCEMENTS",
      isSponsored: true,
      targets: [],
      mediaUrls: [],
      intent: "draft",
    });
    expect(sponsored.success).toBe(true);
    if (sponsored.success) expect(sponsored.data.isSponsored).toBe(true);

    expect(
      schema.safeParse({
        id: VALID_UUID,
        title: "Archived",
        category: "STANDINGS",
        targets: [
          {
            platform: "DISCORD",
            content: "Standings",
            channelKey: "league-standings",
          },
        ],
        mediaUrls: [],
        intent: "draft",
      }).success,
    ).toBe(false);
  });

  it("allows a draft with no targets", () => {
    // Arrange
    const input = {
      id: ` ${VALID_UUID} `,
      title: "Season 7 Open",
      category: "ANNOUNCEMENTS",
      targets: [],
      mediaUrls: [],
      intent: "draft",
    };

    // Act
    const result = schema.safeParse(input);

    // Assert
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.id).toBe(VALID_UUID);
      expect(result.data.targets).toEqual([]);
    }
  });

  it("requires at least one target when publishing", () => {
    // Arrange
    const input = {
      id: VALID_UUID,
      title: "Season 7 Open",
      category: "ANNOUNCEMENTS",
      targets: [],
      mediaUrls: [],
      intent: "publish",
    };

    // Act
    const result = schema.safeParse(input);

    // Assert
    expect(result.success).toBe(false);
  });

  it("accepts publishing with a platform target", () => {
    // Arrange
    const input = {
      id: VALID_UUID,
      title: "Season 7 Open",
      category: "ANNOUNCEMENTS",
      targets: [{ platform: "DISCORD", content: "Registration is open", channelKey: "announcements" }],
      mediaUrls: [],
      intent: "publish",
    };

    // Act
    const result = schema.safeParse(input);

    // Assert
    expect(result.success).toBe(true);
  });
});

describe("editPublishedPostSchema", () => {
  it("rejects an empty targets array", () => {
    // Arrange
    const input = {
      id: VALID_UUID,
      title: "Season 7 Open",
      category: "ANNOUNCEMENTS",
      hasMedia: false,
      targets: [],
    };

    // Act
    const result = editPublishedPostSchema.safeParse(input);

    // Assert
    expect(result.success).toBe(false);
  });

  it("rejects duplicate platforms", () => {
    // Arrange
    const input = {
      id: VALID_UUID,
      title: "Season 7 Open",
      category: "ANNOUNCEMENTS",
      hasMedia: false,
      targets: [
        { platform: "DISCORD", content: "Registration is open" },
        { platform: "DISCORD", content: "Registration closes Friday" },
      ],
    };

    // Act
    const result = editPublishedPostSchema.safeParse(input);

    // Assert
    expect(result.success).toBe(false);
  });

  it("rejects Telegram text over 1024 characters when media is present", () => {
    // Arrange
    const input = {
      id: VALID_UUID,
      title: "T",
      category: "ANNOUNCEMENTS",
      hasMedia: true,
      targets: [{ platform: "TELEGRAM", content: "a".repeat(1022) }],
    };

    // Act
    const result = editPublishedPostSchema.safeParse(input);

    // Assert
    expect(result.success).toBe(false);
  });

  it("allows Telegram text up to 4096 characters without media", () => {
    // Arrange
    const input = {
      id: VALID_UUID,
      title: "T",
      category: "ANNOUNCEMENTS",
      hasMedia: false,
      targets: [{ platform: "TELEGRAM", content: "a".repeat(4093) }],
    };

    // Act
    const result = editPublishedPostSchema.safeParse(input);

    // Assert
    expect(result.success).toBe(true);
  });
});

describe("deletePostTargetSchema", () => {
  it("accepts and trims the post and target IDs", () => {
    // Arrange
    const input = {
      postId: ` ${VALID_UUID} `,
      targetId: ` ${VALID_UUID} `,
    };

    // Act
    const result = deletePostTargetSchema.safeParse(input);

    // Assert
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        postId: VALID_UUID,
        targetId: VALID_UUID,
        skipExternalDelete: false,
      });
    }
  });

  it("rejects an empty ID", () => {
    // Arrange
    const input = { postId: " ", targetId: VALID_UUID };

    // Act
    const result = deletePostTargetSchema.safeParse(input);

    // Assert
    expect(result.success).toBe(false);
  });
});

describe("evaluatePlatformLimits", () => {
  it("accepts FACEIT at exact 3-line and 340-char boundaries", () => {
    expect(
      evaluatePlatformLimits({
        platform: "FACEIT",
        title: "Match update",
        text: "First line\nSecond line",
      }).isValid,
    ).toBe(true);

    expect(
      evaluatePlatformLimits({
        platform: "FACEIT",
        title: "Match",
        text: "a".repeat(334),
      }).isValid,
    ).toBe(true);
  });

  it("rejects FACEIT on 4th line or 341st char", () => {
    const overLines = evaluatePlatformLimits({
      platform: "FACEIT",
      title: "Match update",
      text: "First line\nSecond line\nThird line",
    });
    expect(overLines.isOverLineLimit).toBe(true);
    expect(overLines.isValid).toBe(false);

    const overChars = evaluatePlatformLimits({
      platform: "FACEIT",
      title: "Match",
      text: "a".repeat(335),
    });
    expect(overChars.isOverCharLimit).toBe(true);
    expect(overChars.isValid).toBe(false);
  });
});
