"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ACTIVE_PLATFORMS,
  PLATFORM_REGISTRY,
  POST_CATEGORIES,
} from "@/config/platforms";
import type { PostWithTargets } from "@/modules/posts/actions";
import Checkbox from "@/components/editor/checkbox";
import StatusBadge, {
  PlatformStatusChip,
} from "@/components/posts/status-badge";

type StatusFilter = "ALL" | "DRAFT" | "PUBLISHED" | "ATTENTION";
type CategoryFilter =
  | (typeof POST_CATEGORIES)[number]["key"]
  | "ALL";
type PlatformFilter = (typeof ACTIVE_PLATFORMS)[number] | "ALL";

const createdAtFormatter = new Intl.DateTimeFormat("en", {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short",
});

const STATUS_FILTERS: readonly {
  label: string;
  value: StatusFilter;
}[] = [
  { label: "All", value: "ALL" },
  { label: "Drafts", value: "DRAFT" },
  { label: "Published", value: "PUBLISHED" },
  { label: "Needs Attention", value: "ATTENTION" },
];

function decodeNumericEntity(
  entity: string,
  decimal: string | undefined,
  hexadecimal: string | undefined,
): string {
  const codePoint =
    decimal === undefined
      ? Number.parseInt(hexadecimal ?? "", 16)
      : Number.parseInt(decimal, 10);

  if (
    codePoint >= 0x20 &&
    codePoint <= 0x10ffff &&
    (codePoint < 0xd800 || codePoint > 0xdfff)
  ) {
    return String.fromCodePoint(codePoint);
  }

  return entity;
}

function getPreview(content: string): string {
  return content
    .replace(/^[ \t]*(?:`{3,}|~{3,})[^\r\n]*(?:\r?\n|$)/gm, "")
    .replace(/^(?: {4}|\t)/gm, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<((?:https?:\/\/|www\.)[^>\s]+)>/gi, "$1")
    .replace(/<t:\d+(?::[A-Za-z])?>/g, "")
    .replace(/^\s*\[[^\]]+\]:\s*\S+.*$/gm, "")
    .replace(/!\[([^\]\n]*)\]\((?:<[^>\n]*>|[^)\s]+)\)/g, "$1")
    .replace(/\[([^\]]+)\]\s*\[[^\]]*\]/g, "$1")
    .replace(/\[([^\]\n]+)\]\((?:<[^>\n]*>|[^)\s]+)\)/g, "$1")
    .replace(/<\/?[a-zA-Z][^>]*>/g, "")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&copy;/gi, "©")
    .replace(/&reg;/gi, "®")
    .replace(/&mdash;/gi, "—")
    .replace(/&ndash;/gi, "–")
    .replace(/&hellip;/gi, "…")
    .replace(/&rsquo;/gi, "’")
    .replace(/&ldquo;/gi, "“")
    .replace(/&rdquo;/gi, "”")
    .replace(/&#(\d+);|&#x([0-9a-fA-F]+);/gi, decodeNumericEntity)
    .replace(/&amp;/gi, "&")
    .replace(/^[ \t]*\|?[ \t]*:?-{3,}:?[ \t]*(?:\|[ \t]*:?-{3,}:?[ \t]*)+\|?[ \t]*$/gm, "")
    .replace(/^[ \t]{0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})[ \t]*$/gm, "")
    .replace(/(^|\n)[ \t]{0,3}[-*+][ \t]+\[[ xX]\][ \t]*/g, "$1")
    .replace(/\|/g, " ")
    .replace(/(^|\n)[ \t]{0,3}#{1,6}[ \t]+/g, "$1")
    .replace(/(^|\n)[ \t]{0,3}>[ \t]?/g, "$1")
    .replace(/(^|\n)[ \t]{0,3}(?:[-*+]|\d+[.)])[ \t]+/g, "$1")
    .replace(/\*\*|__|~~|`+/g, "")
    .replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, "$1")
    .replace(/(?<!\w)_([^_]+)_(?!\w)/g, "$1")
    .replace(/\\([!"#$%&'()*+,\-\.\/:;<=>?@[\\\]^_`{|}~])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

type PostsListProps = {
  posts: PostWithTargets[];
};

export default function PostsList({ posts }: PostsListProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("ALL");
  const [platformFilter, setPlatformFilter] = useState<PlatformFilter>("ALL");
  const [sponsoredOnly, setSponsoredOnly] = useState(false);
  const [search, setSearch] = useState("");

  const statusCounts: Record<StatusFilter, number> = {
    ALL: posts.length,
    DRAFT: posts.filter((post) => post.status === "DRAFT").length,
    PUBLISHED: posts.filter((post) => post.status === "PUBLISHED").length,
    ATTENTION: posts.filter(
      (post) => post.status === "PARTIAL" || post.status === "FAILED",
    ).length,
  };
  const normalizedSearch = search.trim().toLocaleLowerCase();
  const filteredPosts = posts.filter((post) => {
    const matchesStatus =
      statusFilter === "ALL" ||
      (statusFilter === "ATTENTION"
        ? post.status === "PARTIAL" || post.status === "FAILED"
        : post.status === statusFilter);
    const matchesCategory =
      categoryFilter === "ALL" || post.category === categoryFilter;
    const matchesPlatform =
      platformFilter === "ALL" ||
      post.targets.some((target) => target.platform === platformFilter);
    const matchesSponsored = !sponsoredOnly || post.isSponsored;
    const matchesSearch =
      normalizedSearch.length === 0 ||
      (post.title ?? "").toLocaleLowerCase().includes(normalizedSearch) ||
      post.targets.some((target) =>
        target.content.toLocaleLowerCase().includes(normalizedSearch),
      );

    return (
      matchesStatus &&
      matchesCategory &&
      matchesPlatform &&
      matchesSponsored &&
      matchesSearch
    );
  });
  const hasFilters =
    statusFilter !== "ALL" ||
    categoryFilter !== "ALL" ||
    platformFilter !== "ALL" ||
    sponsoredOnly ||
    search.length > 0;

  const clearFilters = () => {
    setStatusFilter("ALL");
    setCategoryFilter("ALL");
    setPlatformFilter("ALL");
    setSponsoredOnly(false);
    setSearch("");
  };

  return (
    <div className="flex w-full min-w-0 flex-col gap-4">
      <section
        aria-label="Filter posts"
        className="@container flex flex-col gap-4 rounded-xl border border-border bg-surface p-4 sm:p-6"
      >
        <div className="grid grid-cols-2 gap-2 @md:flex @md:flex-wrap" role="group" aria-label="Status">
          {STATUS_FILTERS.map((filter) => (
            <button
              key={filter.value}
              type="button"
              aria-pressed={statusFilter === filter.value}
              onClick={() => setStatusFilter(filter.value)}
              className={`rounded-md border px-3 py-2 text-sm font-medium transition-colors ${
                statusFilter === filter.value
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-background text-muted hover:text-foreground"
              }`}
            >
              {filter.label}{" "}
              <span className="font-mono tabular-nums">
                {statusCounts[filter.value]}
              </span>
            </button>
          ))}
          {hasFilters ? (
            <button
              type="button"
              onClick={clearFilters}
              className="col-span-2 rounded-md px-3 py-2 text-sm font-medium text-muted underline underline-offset-4 hover:text-foreground @md:ml-auto"
            >
              Clear filters
            </button>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-3 @xs:grid-cols-2 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)]">
          <label className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-muted">
            Category
            <select
              value={categoryFilter}
              onChange={(event) => {
                const value = event.currentTarget.value;
                const category = POST_CATEGORIES.find(
                  (candidate) => candidate.key === value,
                );
                setCategoryFilter(category?.key ?? "ALL");
              }}
              className="h-10 w-full min-w-0 rounded-md border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-primary"
            >
              <option value="ALL">All categories</option>
              {POST_CATEGORIES.map((category) => (
                <option
                  key={category.key}
                  value={category.key}
                  disabled={category.archived}
                >
                  {category.label}
                  {category.archived ? " (archived)" : ""}
                </option>
              ))}
            </select>
          </label>

          <label className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-muted">
            Platform
            <select
              value={platformFilter}
              onChange={(event) => {
                const value = event.currentTarget.value;
                const platform = ACTIVE_PLATFORMS.find(
                  (candidate) => candidate === value,
                );
                setPlatformFilter(platform ?? "ALL");
              }}
              className="h-10 w-full min-w-0 rounded-md border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-primary"
            >
              <option value="ALL">All platforms</option>
              {ACTIVE_PLATFORMS.map((platform) => (
                <option key={platform} value={platform}>
                  {PLATFORM_REGISTRY[platform].label}
                </option>
              ))}
            </select>
          </label>

          <div className="flex flex-col gap-3 @xs:col-span-2 @md:flex-row @md:items-end @2xl:col-span-1">
            <label className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-muted @md:flex-1">
              Search
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.currentTarget.value)}
                placeholder="Search by title or text..."
                className="h-10 w-full min-w-0 rounded-md border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted focus:border-primary"
              />
            </label>

            <label className="flex h-10 w-full shrink-0 items-center gap-2 rounded-md border border-border bg-background px-3 text-sm text-foreground @md:w-fit">
              <Checkbox checked={sponsoredOnly} onChange={setSponsoredOnly} />
              Sponsored
            </label>
          </div>
        </div>
      </section>

      {filteredPosts.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface px-6 py-10 text-center">
          <h2 className="font-semibold text-foreground">
            {posts.length === 0 ? "No posts yet" : "No matching posts"}
          </h2>
          <p className="mt-2 text-sm text-muted">
            {posts.length === 0
              ? "Create a post to start building your archive."
              : "Try a different search or clear the selected filters."}
          </p>
          {posts.length > 0 && hasFilters ? (
            <button
              type="button"
              onClick={clearFilters}
              className="mt-4 text-sm font-semibold text-primary underline underline-offset-4"
            >
              Clear filters
            </button>
          ) : null}
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {filteredPosts.map((post) => {
            const title = post.title ?? "Untitled";
            const thumbnail = post.mediaUrls[0];
            const preview = getPreview(
              post.targets.find((target) => target.content.trim().length > 0)
                ?.content ?? "",
            );

            return (
              <li
                key={post.id}
                className="rounded-xl border border-border bg-surface transition-colors hover:border-primary/40 focus-within:border-primary"
              >
                <Link
                  href={`/posts/${post.id}`}
                  className="flex min-w-0 items-center gap-3 p-3 outline-none focus-visible:ring-2 focus-visible:ring-primary sm:min-h-32 sm:gap-4 sm:p-4"
                >
                  <div className="flex h-16 w-16 shrink-0 self-center items-center justify-center overflow-hidden rounded-lg border border-border bg-background/60 sm:h-24 sm:w-32">
                    {thumbnail ? (
                      // External R2 URLs are intentionally rendered with a plain img.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={thumbnail}
                        alt={`Banner for ${title}`}
                        loading="lazy"
                        className="h-full w-full object-cover object-center"
                      />
                    ) : (
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        fill="none"
                        className="h-8 w-8 text-muted/50"
                      >
                        <rect
                          x="3.75"
                          y="4.75"
                          width="16.5"
                          height="14.5"
                          rx="2"
                          stroke="currentColor"
                          strokeWidth="1.5"
                        />
                        <circle
                          cx="9"
                          cy="10"
                          r="1.5"
                          fill="currentColor"
                        />
                        <path
                          d="m5 17 4.5-4 3 2.5 2.5-2 4 3.5"
                          stroke="currentColor"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="1.5"
                        />
                      </svg>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <h2 className="break-words text-base font-semibold text-foreground">
                      {title}
                    </h2>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <StatusBadge status={post.status} />
                      <span className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                        {POST_CATEGORIES.find(
                          (category) => category.key === post.category,
                        )?.label ?? post.category}
                      </span>
                      {post.isSponsored ? (
                        <span className="rounded-full border border-warning/40 bg-warning/10 px-2.5 py-1 text-xs font-medium text-warning">
                          Sponsored
                        </span>
                      ) : null}
                      <time
                        dateTime={post.createdAt.toISOString()}
                        className="text-xs text-muted tabular-nums"
                      >
                        {createdAtFormatter.format(post.createdAt)}
                      </time>
                    </div>
                    <p className="mt-2 line-clamp-2 break-words text-sm text-muted">
                      {preview || "No text yet"}
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {ACTIVE_PLATFORMS.map((platform) => {
                        const target = post.targets.find(
                          (candidate) => candidate.platform === platform,
                        );
                        if (!target) return null;

                        return (
                          <span
                            key={platform}
                            className="inline-flex max-w-full items-center gap-1"
                          >
                            <PlatformStatusChip
                              label={
                                platform === "DISCORD" &&
                                target.channelKey !== "default"
                                  ? `${PLATFORM_REGISTRY[platform].label} #${target.channelKey}`
                                  : PLATFORM_REGISTRY[platform].label
                              }
                              status={target.status}
                              isDraft={post.status === "DRAFT"}
                            />
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
