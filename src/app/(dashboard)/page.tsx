import Link from "next/link";
import { PLATFORM_REGISTRY } from "@/config/platforms";
import StatusBadge, {
  PlatformStatusChip,
} from "@/components/posts/status-badge";
import { getPosts, type PostWithTargets } from "@/modules/posts/actions";
import { getSocialAdapter } from "@/services/social";

const ALL_PLATFORMS = [
  "DISCORD",
  "TELEGRAM",
  "SITE",
  "TWITTER",
  "FACEIT",
] as const satisfies readonly (keyof typeof PLATFORM_REGISTRY)[];

const createdAtFormatter = new Intl.DateTimeFormat("en", {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short",
});

export default async function DashboardPage() {
  const result = await getPosts();

  return (
    <section className="flex w-full min-w-0 flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          Dashboard
        </h1>
        <Link
          href="/posts/new"
          className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-primary-hover"
        >
          + New Post
        </Link>
      </header>

      {!result.success ? (
        <>
          <div
            role="alert"
            className="rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 break-words text-sm text-danger"
          >
            {result.error}
          </div>
          <PlatformsCard />
        </>
      ) : (
        <DashboardContent posts={result.data} />
      )}
    </section>
  );
}

function DashboardContent({ posts }: { posts: PostWithTargets[] }) {
  const publishedCount = posts.filter(
    (post) => post.status === "PUBLISHED",
  ).length;
  const draftCount = posts.filter((post) => post.status === "DRAFT").length;
  const attentionPosts = posts.filter(
    (post) => post.status === "PARTIAL" || post.status === "FAILED",
  );
  const attentionCount = attentionPosts.length;
  const hasFailedPosts = attentionPosts.some(
    (post) => post.status === "FAILED",
  );
  const attentionCardClass =
    attentionCount === 0
      ? "border-border bg-surface"
      : hasFailedPosts
        ? "border-danger/40 bg-danger/5"
        : "border-warning/40 bg-warning/5";
  const attentionValueClass =
    attentionCount === 0
      ? "text-foreground"
      : hasFailedPosts
        ? "text-danger"
        : "text-warning";
  const metrics = [
    {
      label: "Total Posts",
      value: posts.length,
      cardClass: "border-border bg-surface",
      valueClass: "text-foreground",
    },
    {
      label: "Published",
      value: publishedCount,
      cardClass: "border-border bg-surface",
      valueClass: "text-foreground",
    },
    {
      label: "Drafts",
      value: draftCount,
      cardClass: "border-border bg-surface",
      valueClass: "text-foreground",
    },
    {
      label: "Needs Attention",
      value: attentionCount,
      cardClass: attentionCardClass,
      valueClass: attentionValueClass,
    },
  ];

  return (
    <>
      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric) => (
          <article
            key={metric.label}
            className={`rounded-xl border p-4 ${metric.cardClass}`}
          >
            <h2 className="text-sm font-medium text-muted">{metric.label}</h2>
            <p
              className={`mt-2 text-3xl font-semibold tabular-nums ${metric.valueClass}`}
            >
              {metric.value}
            </p>
          </article>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(16rem,1fr)]">
        <section className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-surface p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-foreground">
              Needs Attention
            </h2>
            <span className="font-mono text-sm tabular-nums text-muted">
              {attentionCount}
            </span>
          </div>
          {attentionCount === 0 ? (
            <p className="rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm font-medium text-success">
              No delivery failures recorded
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {attentionPosts.map((post) => (
                <li key={post.id} className="py-3 first:pt-0 last:pb-0">
                  <Link
                    href={`/posts/${post.id}`}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <span className="min-w-0 truncate font-medium text-foreground hover:text-primary">
                      {post.title ?? "Untitled"}
                    </span>
                    <StatusBadge status={post.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <PlatformsCard />
      </div>

      <section className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-foreground">
            Recent Posts
          </h2>
          <Link
            href="/posts"
            className="text-sm font-medium text-primary underline underline-offset-4 hover:text-primary-hover"
          >
            View all
          </Link>
        </div>
        {posts.length === 0 ? (
          <p className="rounded-lg border border-border bg-background px-4 py-6 text-center text-sm text-muted">
            No posts yet. Create a post to start your registry.
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {posts.slice(0, 5).map((post) => (
              <li key={post.id} className="py-3 first:pt-0 last:pb-0">
                <Link
                  href={`/posts/${post.id}`}
                  className="flex flex-col gap-2 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-primary sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <h3 className="truncate font-medium text-foreground hover:text-primary">
                      {post.title ?? "Untitled"}
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <StatusBadge status={post.status} />
                      <time
                        dateTime={post.createdAt.toISOString()}
                        className="text-xs text-muted tabular-nums"
                      >
                        {createdAtFormatter.format(post.createdAt)}
                      </time>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {post.targets.map((target) => (
                      <PlatformStatusChip
                        key={target.id}
                        label={PLATFORM_REGISTRY[target.platform].label}
                        status={target.status}
                        isDraft={post.status === "DRAFT"}
                      />
                    ))}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function PlatformsCard() {
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-surface p-4 sm:p-5">
      <h2 className="text-lg font-semibold text-foreground">Platforms</h2>
      <ul className="flex flex-col gap-2">
        {ALL_PLATFORMS.map((platform) => {
          const adapter = getSocialAdapter(platform);
          const config = PLATFORM_REGISTRY[platform];

          return (
            <li
              key={platform}
              className={`flex items-center justify-between gap-3 rounded-lg border border-border bg-background px-3 py-2 ${
                adapter === null ? "opacity-60" : ""
              }`}
            >
              <div className="min-w-0">
                <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <span
                    aria-hidden="true"
                    className={`size-1.5 shrink-0 rounded-full ${
                      adapter === null ? "bg-muted" : "bg-success"
                    }`}
                  />
                  {config.label}
                </span>
                <span className="block text-xs text-muted">
                  {adapter === null ? (
                    <>
                      <span className="font-mono tabular-nums">
                        {config.maxChars}
                      </span>{" "}
                      chars
                      {config.maxLines !== null ? (
                        <>
                          {" · "}
                          <span className="font-mono tabular-nums">
                            {config.maxLines}
                          </span>{" "}
                          lines
                        </>
                      ) : null}
                    </>
                  ) : (
                    <>
                      {adapter.editStrategy === "NATIVE_EDIT"
                        ? "Native Edit"
                        : "Replace on Edit"}{" "}
                      ·{" "}
                      <span className="font-mono tabular-nums">
                        {config.maxChars}
                      </span>{" "}
                      chars
                    </>
                  )}
                </span>
              </div>
              <span className="shrink-0 rounded-full border border-border bg-surface px-2 py-0.5 text-xs font-medium text-muted">
                {adapter === null ? "Planned" : "Enabled"}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
