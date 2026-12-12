import Link from "next/link";
import { notFound } from "next/navigation";
import EditPostForm from "@/components/editor/edit-post-form";
import { getPostById } from "@/modules/posts/actions";

export default async function PostDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const result = await getPostById(id);

  if (!result.success) {
    return (
      <section className="mx-auto flex w-full max-w-3xl flex-col gap-4 rounded-xl border border-danger/40 bg-danger/10 p-6">
        <h1 className="text-xl font-semibold text-foreground">
          Could not load post
        </h1>
        <p role="alert" className="text-sm text-danger">
          {result.error}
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

  if (result.data === null) {
    notFound();
  }

  const post = result.data;

  return (
    <section className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-3">
          <Link
            href="/posts"
            className="self-start text-sm font-medium text-muted hover:text-foreground"
          >
            ← Back to Posts
          </Link>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">
            {post.title ?? "Untitled"}
          </h1>
        </div>
        <span className="rounded-full bg-border/50 px-3 py-1.5 text-xs font-medium text-foreground">
          {post.status}
        </span>
      </header>
      <EditPostForm key={`${post.id}-${post.status}`} post={post} />
    </section>
  );
}
