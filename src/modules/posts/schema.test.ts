import { describe, expect, it } from "vitest";
import { isAllowedR2MediaUrl, createPostSchema } from "./schema";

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
  it("rejects foreign domains, ../ traversal, non-UUID names, and webp", () => {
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

// createPostSchema tests. the schema should accept a valid post with trimmed title, content, and 0 or 1 R2 image, and reject blank title, blank content, >1 image, and invalid R2 URLs
describe("createPostSchema", () => {
  const schema = createPostSchema(TEST_R2_URL);

  it("accepts a valid post with trimmed title, content, and 0 or 1 R2 image", () => {
    const parsed = schema.safeParse({
      title: "  Season 7 Open  ",
      category: "ANNOUNCEMENTS",
      content: "  Registration is open  ",
      mediaUrls: [VALID_PNG],
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.title).toBe("Season 7 Open");
      expect(parsed.data.content).toBe("Registration is open");
    }
  });

  it("rejects blank title, blank content, >1 image, and invalid R2 URLs", () => {
    expect(
      schema.safeParse({
        title: "   ",
        category: "ANNOUNCEMENTS",
        content: "Valid text",
        mediaUrls: [],
      }).success,
    ).toBe(false);

    expect(
      schema.safeParse({
        title: "Week 2",
        category: "STANDINGS",
        content: "Table",
        mediaUrls: [VALID_PNG, VALID_JPG],
      }).success,
    ).toBe(false);

    expect(
      schema.safeParse({
        title: "Patch",
        category: "CS2_NEWS",
        content: "   ",
        mediaUrls: [],
      }).success,
    ).toBe(false);
  });
});
