import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatArticleHtml, siteAdapter } from "./site";
import type { PublishPayload } from "./types";

const mocks = vi.hoisted(() => ({
  env: {
    CSCL_OPEN_API_URL: "https://api.example.test/open",
    CSCL_OPEN_API_KEY: "cscl_dev_test" as string | undefined,
  },
}));

vi.mock("@/config/env", () => ({ env: mocks.env }));

const BANNER_URL = "https://media.example.com/images/banner.png";
const COVER = {
  url: "https://cdn.cscl.gg/static/articles/abc/1920.jpg",
  width: 1920,
  height: 1080,
  blur: "data:image/jpeg;base64,AAAA",
};

function createPayload(
  overrides: Partial<PublishPayload> = {},
): PublishPayload {
  return {
    title: "Matchday",
    text: "Live now",
    mediaUrls: [],
    channelKey: "default",
    ...overrides,
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

const article = (status = 201) =>
  json({ status: String(status), payload: { article: { id: 58 } } }, status);

const apiError = (status: number, code: string, message: string) =>
  json({ status: String(status), code, message }, status);

function edit(externalId: string, payload: PublishPayload) {
  if (!siteAdapter.edit) throw new Error("SITE adapter does not support edit.");
  return siteAdapter.edit(externalId, payload);
}

function remove(externalId: string) {
  if (!siteAdapter.delete) {
    throw new Error("SITE adapter does not support delete.");
  }
  return siteAdapter.delete(externalId);
}

function sentBody(init: RequestInit | undefined): unknown {
  return typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
}

beforeEach(() => {
  mocks.env.CSCL_OPEN_API_KEY = "cscl_dev_test";
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("formatArticleHtml", () => {
  it("maps headings, inline styles and paragraphs", () => {
    expect(
      formatArticleHtml(
        "# One\n## Two\n### Three\n\n**bold** *it* _also_ ~~old~~ `a<b`\nnext line",
      ),
    ).toBe(
      "<h2>One</h2><h2>Two</h2><h3>Three</h3><p><strong>bold</strong> <em>it</em> <em>also</em> <s>old</s> <code>a&lt;b</code><br>next line</p>",
    );
  });

  it("builds lists, quotes, rules and code blocks", () => {
    expect(
      formatArticleHtml(
        "- a\n- b\n\n1. c\n\n2. d\n> quoted\n> more\n---\n```js\nif (a < b) **x**\n```",
      ),
    ).toBe(
      "<ul><li>a</li><li>b</li></ul><ol><li>c</li><li>d</li></ol><blockquote><p>quoted<br>more</p></blockquote><hr><pre><code>if (a &lt; b) **x**</code></pre>",
    );
  });

  it("removes angle brackets around links and keeps URLs intact", () => {
    expect(
      formatArticleHtml(
        "[label](<https://cscl.gg/a_b_c>) <https://cscl.gg/x?a=1&b=2> [wiki](https://w.test/A_(b))",
      ),
    ).toBe(
      '<p><a href="https://cscl.gg/a_b_c">label</a> <a href="https://cscl.gg/x?a=1&amp;b=2">https://cscl.gg/x?a=1&amp;b=2</a> <a href="https://w.test/A_(b)">wiki</a></p>',
    );
  });

  it("escapes raw HTML and never builds non-http links", () => {
    const html = formatArticleHtml(
      '<script>alert(1)</script> [x](javascript:alert(1)) [q](https://a.test/"onmouseover="y)',
    );

    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain('href="javascript');
    expect(html).toContain(
      'href="https://a.test/&quot;onmouseover=&quot;y"',
    );
  });
});

describe("siteAdapter.publish", () => {
  it("writes a text-only article with only the allowed fields", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(article());

    const result = await siteAdapter.publish(createPayload());

    expect(result).toMatchObject({ success: true, externalId: "58" });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0] ?? [];
    expect(url).toBe("https://api.example.test/open/articles");
    expect(init?.method).toBe("POST");
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer cscl_dev_test",
    );
    expect(sentBody(init)).toStrictEqual({
      title: "Matchday",
      content: "<p>Live now</p>",
      sponsored: false,
      status: "published",
    });
  });

  it("uploads the banner and sends the answered cover", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response("image-bytes", {
          headers: { "Content-Type": "image/png" },
        }),
      )
      .mockResolvedValueOnce(json({ payload: { cover: COVER } }))
      .mockResolvedValueOnce(article());

    const result = await siteAdapter.publish(
      createPayload({ mediaUrls: [BANNER_URL], isSponsored: true }),
    );

    expect(result.success).toBe(true);
    const [download, upload, create] = fetchSpy.mock.calls;
    expect(download?.[0]).toBe(BANNER_URL);
    expect(download?.[1]?.headers).toBeUndefined();
    expect(upload?.[0]).toBe("https://api.example.test/open/articles/images");
    const form = upload?.[1]?.body;
    expect(form).toBeInstanceOf(FormData);
    expect(form instanceof FormData ? form.get("file") : null).toBeInstanceOf(
      Blob,
    );
    expect(sentBody(create?.[1])).toMatchObject({
      sponsored: true,
      cover: COVER,
    });
  });

  it("writes no article when the cover upload fails", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response("image-bytes"))
      .mockResolvedValueOnce(apiError(400, "BAD_IMAGE", "Unreadable"));

    const result = await siteAdapter.publish(
      createPayload({ mediaUrls: [BANNER_URL] }),
    );

    expect(result).toMatchObject({
      success: false,
      errorMessage: "CSCL API error (400): [BAD_IMAGE] Unreadable",
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("reports a failed banner download", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("", { status: 404 }),
    );

    const result = await siteAdapter.publish(
      createPayload({ mediaUrls: [BANNER_URL] }),
    );

    expect(result.errorMessage).toBe(
      "Failed to download the banner image (HTTP 404).",
    );
  });

  it.each([
    {
      response: () => apiError(401, "KEY_EXPIRED", "This API key expired"),
      error: "CSCL API error (401): [KEY_EXPIRED] This API key expired",
    },
    {
      response: () => new Response("Bad gateway", { status: 502 }),
      error: "CSCL API error (502): HTTP 502",
    },
    {
      response: () => json({ payload: {} }, 201),
      error: "CSCL API returned an unexpected response.",
    },
  ])("returns '$error'", async ({ response, error }) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(response());

    const result = await siteAdapter.publish(createPayload());

    expect(result).toMatchObject({ success: false, errorMessage: error });
  });

  it("returns a clean error on timeout", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(
      new DOMException("The operation timed out.", "TimeoutError"),
    );

    const result = await siteAdapter.publish(createPayload());

    expect(result).toEqual({
      success: false,
      errorMessage: "CSCL API request failed: The operation timed out.",
    });
  });

  it("does not call the network without an API key", async () => {
    mocks.env.CSCL_OPEN_API_KEY = undefined;
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const expected = {
      success: false,
      errorMessage: "CSCL_OPEN_API_KEY is not configured",
    };

    expect(
      await siteAdapter.publish(createPayload({ mediaUrls: [BANNER_URL] })),
    ).toEqual(expected);
    expect(await edit("58", createPayload())).toEqual(expected);
    expect(await remove("58")).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("siteAdapter.edit", () => {
  it("patches title, content and sponsored without a cover", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(article(200));

    const result = await edit(
      "58",
      createPayload({ mediaUrls: [BANNER_URL], isSponsored: true }),
    );

    expect(result).toMatchObject({ success: true, externalId: "58" });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0] ?? [];
    expect(url).toBe("https://api.example.test/open/articles/58");
    expect(init?.method).toBe("PATCH");
    expect(sentBody(init)).toStrictEqual({
      title: "Matchday",
      content: "<p>Live now</p>",
      sponsored: true,
    });
  });

  it("surfaces the API code and message", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      apiError(409, "ARTICLE_DELETED", "Restore it first"),
    );

    const result = await edit("58", createPayload());

    expect(result.errorMessage).toBe(
      "CSCL API error (409): [ARTICLE_DELETED] Restore it first",
    );
  });
});

describe("siteAdapter.delete", () => {
  it.each([
    { name: "200", response: () => article(200), deleted: true },
    {
      name: "404 NO_SUCH_ARTICLE",
      response: () => apiError(404, "NO_SUCH_ARTICLE", "No article"),
      deleted: true,
    },
    {
      name: "403",
      response: () => apiError(403, "MISSING_SCOPE", "No scope"),
      deleted: false,
    },
  ])("returns $deleted on $name", async ({ response, deleted }) => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(response());

    expect(await remove("58")).toBe(deleted);
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://api.example.test/open/articles/58",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("returns false on a network error", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));

    expect(await remove("58")).toBe(false);
  });
});
