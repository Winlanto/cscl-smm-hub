import { env } from "@/config/env";
import { z } from "zod";

import { PLATFORM_REGISTRY } from "@/config/platforms";
import type {
  PublishPayload,
  PublishResult,
  SocialPlatformAdapter,
} from "./types";

// CSCL Website adapter: writes articles on cscl.gg/articles through the CSCL Open API v1 (`/articles`).

const MISSING_KEY_ERROR = "CSCL_OPEN_API_KEY is not configured";

const errorEnvelopeSchema = z.object({
  code: z.string().min(1).optional(),
  message: z.string().min(1),
});

const articleResponseSchema = z.object({
  payload: z.object({
    article: z.object({ id: z.number().int().positive() }),
  }),
});

// Loose: the API asks for the cover to be sent back exactly as it was answered
const coverSchema = z.looseObject({
  url: z.url(),
  width: z.number().optional(),
  height: z.number().optional(),
  blur: z.string().nullable().optional(),
});

const imageResponseSchema = z.object({
  payload: z.object({ cover: coverSchema }),
});

type ArticleCover = z.infer<typeof coverSchema>;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// Applies bold, strikethrough and italic to text that is already HTML-escaped
function applyInlineStyles(escapedText: string): string {
  return escapedText
    .replace(/\*\*([^\n*]+(?:\*[^\n*]+)*)\*\*/g, "<strong>$1</strong>")
    .replace(/~~([^\n~]+(?:~[^\n~]+)*)~~/g, "<s>$1</s>")
    .replace(
      /(^|[\s(>])\*([^*\s\n](?:[^*\n]*[^*\s\n])?)\*(?=[\s).,!?:;<]|$)/g,
      "$1<em>$2</em>",
    )
    .replace(
      /(^|[\s(>])_([^_\s\n](?:[^_\n]*[^_\s\n])?)_(?=[\s).,!?:;<]|$)/g,
      "$1<em>$2</em>",
    );
}

function renderInline(text: string): string {
  return applyInlineStyles(escapeHtml(text));
}

function renderLink(url: string, labelHtml: string): string {
  return `<a href="${escapeHtml(url).replace(/"/g, "&quot;")}">${labelHtml}</a>`;
}

const HEADING_LINE = /^ {0,3}(#+)[ \t]+(.*)$/;
const RULE_LINE = /^ {0,3}(?:-{3,}|\*{3,}|_{3,})[ \t]*$/;
const QUOTE_LINE = /^ {0,3}>[ \t]?/;
const BULLET_LINE = /^[ \t]*[-*+][ \t]+(.*)$/;
const NUMBERED_LINE = /^[ \t]*\d+[.)][ \t]+(.*)$/;
const CODE_BLOCK_LINE = /^[ \t]*\uE000B\d+\uE001[ \t]*$/;

// Turns tokenized Markdown lines into block-level HTML (headings, lists, quotes, rules, paragraphs)
function renderBlocks(lines: readonly string[]): string {
  const blocks: string[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length === 0) return;
    blocks.push(`<p>${paragraph.map(renderInline).join("<br>")}</p>`);
    paragraph = [];
  };

  let index = 0;
  while (index < lines.length) {
    const line = lines[index] ?? "";
    const heading = HEADING_LINE.exec(line);
    const listPattern = BULLET_LINE.test(line)
      ? BULLET_LINE
      : NUMBERED_LINE.test(line)
        ? NUMBERED_LINE
        : null;

    if (line.trim().length === 0) {
      flush();
    } else if (CODE_BLOCK_LINE.test(line)) {
      flush();
      blocks.push(line.trim());
    } else if (heading) {
      flush();
      const tag = (heading[1]?.length ?? 1) <= 2 ? "h2" : "h3";
      blocks.push(`<${tag}>${renderInline(heading[2]?.trim() ?? "")}</${tag}>`);
    } else if (RULE_LINE.test(line)) {
      flush();
      blocks.push("<hr>");
    } else if (QUOTE_LINE.test(line)) {
      flush();
      const quoted: string[] = [];
      while (QUOTE_LINE.test(lines[index] ?? "")) {
        quoted.push((lines[index] ?? "").replace(QUOTE_LINE, ""));
        index += 1;
      }
      blocks.push(`<blockquote>${renderBlocks(quoted)}</blockquote>`);
      continue;
    } else if (listPattern) {
      flush();
      const items: string[] = [];
      while (index < lines.length) {
        const item = listPattern.exec(lines[index] ?? "");
        if (item) {
          items.push(renderInline(item[1] ?? ""));
        } else if (
          // Blank lines between items keep one list, so numbering does not restart
          (lines[index] ?? "").trim().length > 0 ||
          !listPattern.test(
            lines.slice(index + 1).find((next) => next.trim().length > 0) ?? "",
          )
        ) {
          break;
        }
        index += 1;
      }
      const tag = listPattern === BULLET_LINE ? "ul" : "ol";
      blocks.push(
        `<${tag}>${items.map((item) => `<li>${item}</li>`).join("")}</${tag}>`,
      );
      continue;
    } else {
      paragraph.push(line);
    }
    index += 1;
  }
  flush();
  return blocks.join("");
}

// Converts post Markdown to the HTML subset cscl.gg keeps. All user text is escaped, so raw HTML shows as text.
export function formatArticleHtml(markdown: string): string {
  const tokens: string[] = [];
  // Code and links are set aside so that escaping and inline styles do not touch them
  const stash = (html: string, kind: "B" | "I" = "I"): string => {
    tokens.push(html);
    return `\uE000${kind}${tokens.length - 1}\uE001`;
  };

  const tokenized = markdown
    .replace(/[\uE000\uE001]/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(
      /```(?:[a-zA-Z0-9_-]*[ \t]*\n)?([\s\S]*?)\n?```/g,
      (_match, code: string) =>
        `\n${stash(`<pre><code>${escapeHtml(code)}</code></pre>`, "B")}\n`,
    )
    .replace(/`([^`\n]+)`/g, (_match, code: string) =>
      stash(`<code>${escapeHtml(code)}</code>`),
    )
    // [label](<url>) and [label](url); a plain url may hold one level of parentheses
    .replace(
      /\[([^\]\n]+)\]\((?:<(https?:\/\/[^<>\s]+)>|(https?:\/\/(?:[^\s<>()]|\([^\s<>()]*\))+))\)/g,
      (
        _match,
        label: string,
        bracketedUrl: string | undefined,
        plainUrl: string | undefined,
      ) => stash(renderLink(bracketedUrl ?? plainUrl ?? "", renderInline(label))),
    )
    .replace(/<(https?:\/\/[^<>\s]+)>/g, (_match, url: string) =>
      stash(renderLink(url, escapeHtml(url))),
    );

  // Restoring is recursive because a link label can hold an inline code token
  const restore = (html: string): string =>
    html.replace(/\uE000[BI](\d+)\uE001/g, (_match, index: string) =>
      restore(tokens[Number(index)] ?? ""),
    );

  return restore(renderBlocks(tokenized.split("\n")));
}

type ApiResult<T> =
  | { ok: true; data: T; rawResponse: unknown }
  | {
      ok: false;
      error: string;
      status?: number;
      code?: string;
      rawResponse?: unknown;
    };

// Sends one authenticated CSCL Open API request and validates the response envelope
async function callCsclApi<T>(
  path: string,
  init: RequestInit,
  schema: z.ZodType<T>,
): Promise<ApiResult<T>> {
  const apiKey = env.CSCL_OPEN_API_KEY;
  if (!apiKey) return { ok: false, error: MISSING_KEY_ERROR };

  try {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${apiKey}`);
    const response = await fetch(`${env.CSCL_OPEN_API_URL}${path}`, {
      ...init,
      headers,
      signal: AbortSignal.timeout(10000),
    });

    const rawText = await response.text();
    let rawResponse: unknown;
    if (rawText.length > 0) {
      try {
        rawResponse = JSON.parse(rawText);
      } catch {
        rawResponse = { status: response.status, body: rawText };
      }
    }

    if (!response.ok) {
      const parsedError = errorEnvelopeSchema.safeParse(rawResponse);
      const code = parsedError.success ? parsedError.data.code : undefined;
      const detail = parsedError.success
        ? `${code ? `[${code}] ` : ""}${parsedError.data.message}`
        : `HTTP ${response.status}`;
      return {
        ok: false,
        status: response.status,
        code,
        rawResponse,
        error: `CSCL API error (${response.status}): ${detail}`,
      };
    }

    const parsed = schema.safeParse(rawResponse);
    if (!parsed.success) {
      return {
        ok: false,
        status: response.status,
        rawResponse,
        error: "CSCL API returned an unexpected response.",
      };
    }
    return { ok: true, data: parsed.data, rawResponse };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown network error";
    return { ok: false, error: `CSCL API request failed: ${message}` };
  }
}

function toFailure(result: {
  error: string;
  rawResponse?: unknown;
}): PublishResult {
  return {
    success: false,
    errorMessage: result.error,
    ...(result.rawResponse !== undefined
      ? { rawResponse: result.rawResponse }
      : {}),
  };
}

// Copies the banner from R2 to the CSCL CDN, the only place an article may show pictures from
async function uploadCover(
  imageUrl: string,
): Promise<
  { ok: true; cover: ArticleCover } | { ok: false; failure: PublishResult }
> {
  let image: Blob;
  try {
    const response = await fetch(imageUrl, {
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      return {
        ok: false,
        failure: toFailure({
          error: `Failed to download the banner image (HTTP ${response.status}).`,
        }),
      };
    }
    image = await response.blob();
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown network error";
    return {
      ok: false,
      failure: toFailure({
        error: `Failed to download the banner image: ${message}`,
      }),
    };
  }

  const form = new FormData();
  form.append("file", image, imageUrl.split("/").pop() || "banner");
  const uploaded = await callCsclApi(
    "/articles/images",
    { method: "POST", body: form },
    imageResponseSchema,
  );
  return uploaded.ok
    ? { ok: true, cover: uploaded.data.payload.cover }
    : { ok: false, failure: toFailure(uploaded) };
}

// Fields shared by writing and changing an article; the API rejects any field it does not know
function buildArticleFields(
  payload: PublishPayload,
):
  | {
      ok: true;
      fields: { title: string; content: string; sponsored: boolean };
    }
  | { ok: false; error: string } {
  const title = payload.title?.trim() ?? "";
  const content = formatArticleHtml(payload.text);
  if (title.length === 0 || content.length === 0) {
    return { ok: false, error: "CSCL article needs a title and text." };
  }
  return {
    ok: true,
    fields: { title, content, sponsored: Boolean(payload.isSponsored) },
  };
}

function articlePath(externalId: string): string {
  return `/articles/${encodeURIComponent(externalId)}`;
}

export const siteAdapter: SocialPlatformAdapter = {
  platform: "SITE",
  editStrategy: PLATFORM_REGISTRY.SITE.editStrategy,

  // Uploads the banner (if any) as the cover, then writes a published article
  async publish(payload: PublishPayload): Promise<PublishResult> {
    if (!env.CSCL_OPEN_API_KEY) {
      return { success: false, errorMessage: MISSING_KEY_ERROR };
    }
    const article = buildArticleFields(payload);
    if (!article.ok) {
      return { success: false, errorMessage: article.error };
    }

    let cover: ArticleCover | undefined;
    const bannerUrl = payload.mediaUrls[0];
    if (bannerUrl !== undefined) {
      const uploaded = await uploadCover(bannerUrl);
      if (!uploaded.ok) return uploaded.failure;
      cover = uploaded.cover;
    }

    // No publish_at: the API publishes immediately, and rejects null
    const created = await callCsclApi(
      "/articles",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...article.fields,
          status: "published",
          ...(cover ? { cover } : {}),
        }),
      },
      articleResponseSchema,
    );
    if (!created.ok) return toFailure(created);
    return {
      success: true,
      externalId: String(created.data.payload.article.id),
      rawResponse: created.rawResponse,
    };
  },

  // Changes title, body and sponsored flag in place; the cover is not sent, so it stays
  async edit(
    externalId: string,
    payload: PublishPayload,
  ): Promise<PublishResult> {
    const id = externalId.trim();
    if (id.length === 0) {
      return { success: false, errorMessage: "External ID is empty." };
    }
    const article = buildArticleFields(payload);
    if (!article.ok) {
      return { success: false, errorMessage: article.error };
    }
    const changed = await callCsclApi(
      articlePath(id),
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(article.fields),
      },
      articleResponseSchema,
    );
    if (!changed.ok) return toFailure(changed);
    return {
      success: true,
      externalId: id,
      rawResponse: changed.rawResponse,
    };
  },

  // Deletes the article; an article that no longer exists counts as deleted
  async delete(externalId: string): Promise<boolean> {
    const id = externalId.trim();
    if (id.length === 0) return false;
    const deleted = await callCsclApi(
      articlePath(id),
      { method: "DELETE" },
      z.unknown(),
    );
    return (
      deleted.ok || deleted.status === 404 || deleted.code === "NO_SUCH_ARTICLE"
    );
  },
};
