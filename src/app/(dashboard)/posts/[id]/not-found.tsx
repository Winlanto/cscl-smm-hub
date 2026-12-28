import Link from "next/link";

export default function PostNotFound() {
  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-4 rounded-xl border border-border bg-surface p-6">
      <h1 className="text-xl font-semibold text-foreground">Post not found</h1>
      <p className="text-sm text-muted">
        This post does not exist or has been deleted.
      </p>
      <Link
        href="/posts"
        className="self-start text-sm font-medium text-foreground underline underline-offset-4"
      >
        ← Back to Posts
      </Link>
    </section>
  );
}
