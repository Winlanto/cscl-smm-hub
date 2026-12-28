import { describe, expect, it } from "vitest";
import {
  ACTIVE_PLATFORMS,
  DISCORD_CHANNELS,
  evaluatePlatformLimits,
  getDefaultDiscordChannelKey,
  getDiscordChannelByKey,
  getEditStrategy,
  isActiveDiscordChannelKey,
  POST_CATEGORIES,
} from "./platforms";

describe("Task 2.2 post and Discord registries", () => {
  it("defines the three active/archived category entries", () => {
    expect(POST_CATEGORIES.map((category) => category.key)).toEqual([
      "ANNOUNCEMENTS",
      "STANDINGS",
      "CS2_NEWS",
    ]);
  });

  it("defines Discord channel routing metadata", () => {
    expect(DISCORD_CHANNELS.map((channel) => channel.key)).toEqual([
      "announcements",
      "cs2-news",
      "esea-latest-news",
      "league-standings",
    ]);
    expect(getDiscordChannelByKey("esea-latest-news")?.isSponsored).toBe(true);
  });

  it("returns the category default Discord channel", () => {
    expect(getDefaultDiscordChannelKey("ANNOUNCEMENTS")).toBe("announcements");
    expect(getDefaultDiscordChannelKey("CS2_NEWS")).toBe("cs2-news");
    expect(getDefaultDiscordChannelKey("STANDINGS")).toBe("announcements");
  });

  it("recreates posts only on X and FACEIT", () => {
    expect(getEditStrategy("TWITTER")).toBe("REPLACE_ON_EDIT");
    expect(getEditStrategy("FACEIT")).toBe("REPLACE_ON_EDIT");
    expect(getEditStrategy("DISCORD")).toBe("NATIVE_EDIT");
    expect(getEditStrategy("TELEGRAM")).toBe("NATIVE_EDIT");
    expect(getEditStrategy("SITE")).toBe("NATIVE_EDIT");
  });

  it("rejects archived and unknown Discord channel keys", () => {
    expect(isActiveDiscordChannelKey("league-standings")).toBe(false);
    expect(isActiveDiscordChannelKey("unknown")).toBe(false);
    expect(isActiveDiscordChannelKey("announcements")).toBe(true);
  });
});

describe("CSCL Website limits", () => {
  it("is an active platform", () => {
    expect(ACTIVE_PLATFORMS).toContain("SITE");
  });

  it("does not prepend the title and counts only visible text", () => {
    const limits = evaluatePlatformLimits({
      platform: "SITE",
      title: "Sent separately",
      text: "## Head\n- **bold**\n> [label](<https://cscl.gg>)\n<https://a.gg>",
    });

    expect(limits.formattedText).not.toContain("Sent separately");
    expect(limits.charCount).toBe("Head\nbold\nlabel\nhttps://a.gg".length);
  });
});

describe("X (Twitter) limits", () => {
  const count = (text: string) =>
    evaluatePlatformLimits({ platform: "TWITTER", text }).charCount;

  it("is an active platform", () => {
    expect(ACTIVE_PLATFORMS).toContain("TWITTER");
  });

  it("counts every URL as 23 characters", () => {
    const long = `https://cscl.gg/t?utm_source=${"a".repeat(300)}`;

    expect(count(long)).toBe(23);
    expect(count("http://a.gg")).toBe(23);
    expect(count(`A ${long} B https://b.gg`)).toBe(2 + 23 + 3 + 23);
    expect(
      evaluatePlatformLimits({ platform: "TWITTER", text: long }).isValid,
    ).toBe(true);
  });

  it("counts trailing sentence punctuation outside the URL", () => {
    expect(count("(https://cscl.gg/a).")).toBe(1 + 23 + 2);
    expect(count("https://cscl.gg/a?!")).toBe(23 + 2);
  });

  it("joins title and text as plain text and enforces 280 characters", () => {
    const limits = evaluatePlatformLimits({
      platform: "TWITTER",
      title: "Title",
      text: "a".repeat(274),
    });

    expect(limits.formattedText.startsWith("Title\n\n")).toBe(true);
    expect(limits.charCount).toBe(281);
    expect(limits.isValid).toBe(false);
  });
});

describe("X (Twitter) line breaks", () => {
  const text = "One\r\nTwo\r\n\r\n\r\n\r\nThree\n\n\nFour";

  it("normalizes CRLF and collapses blank lines, with or without a title", () => {
    const expected = "One\nTwo\n\nThree\n\nFour";
    const limits = evaluatePlatformLimits({ platform: "TWITTER", text });

    expect(limits.formattedText).toBe(expected);
    expect(limits.charCount).toBe(expected.length);
    expect(
      evaluatePlatformLimits({ platform: "TWITTER", title: "Title", text })
        .formattedText,
    ).toBe(`Title\n\n${expected}`);
  });

  it("leaves other platforms unchanged", () => {
    expect(
      evaluatePlatformLimits({ platform: "DISCORD", text }).formattedText,
    ).toBe(text);
  });
});
