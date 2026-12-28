import { describe, expect, it } from "vitest";
import {
  DISCORD_CHANNELS,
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
