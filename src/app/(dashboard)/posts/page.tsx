import Link from "next/link";
import { getPosts } from "@/modules/posts/actions";

const createdAtFormatter = new Intl.DateTimeFormat("en", {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short",
});

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case "PUBLISHED":
      return "bg-success/10 text-success";
    case "FAILED":
      return "bg-danger/10 text-danger";
    case "PARTIAL":
      return "bg-warning/10 text-warning";
    default:
      return "bg-border/50 text-muted";
  }
}

export default async function PostsPage() {
  const result = await getPosts();

  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          Posts
        </h1>
        <Link
          href="/posts/new"
          className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
        >
          New Post
        </Link>
      </header>

      {!result.success ? (
        <div
          role="alert"
          className="rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger"
        >
          {result.error}
        </div>
      ) : result.data.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface px-6 py-10 text-center">
          <h2 className="font-semibold text-foreground">No posts yet</h2>
          <p className="mt-2 text-sm text-muted">
            Create a post to start building your archive.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {result.data.map((post) => {
            const title = post.title ?? "Untitled";
            const thumbnail = post.mediaUrls[0];

            return (
              <li
                key={post.id}
                className="rounded-xl border border-border bg-surface transition-colors hover:border-primary/40 focus-within:border-primary"
              >
                <Link
                  href={`/posts/${post.id}`}
                  className="flex flex-col gap-4 p-4 outline-none focus-visible:ring-2 focus-visible:ring-primary sm:flex-row sm:items-start"
                >
                  {thumbnail ? (
                    // External R2 URLs are intentionally rendered with a plain img.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={thumbnail}
                      alt={`Banner for ${title}`}
                      loading="lazy"
                      className="h-24 w-full rounded-md border border-border object-cover sm:w-36"
                    />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-semibold text-foreground">{title}</h2>
                      <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                        {post.category}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-medium ${getStatusBadgeClass(post.status)}`}
                      >
                        {post.status}
                      </span>
                    </div>
                    <time
                      dateTime={post.createdAt.toISOString()}
                      className="mt-2 block text-xs text-muted tabular-nums"
                    >
                      {createdAtFormatter.format(post.createdAt)}
                    </time>
                    <p className="mt-3 whitespace-pre-wrap text-sm text-muted line-clamp-3">
                      {post.targets[0]?.content ?? "—"}
                    </p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
