import Link from "next/link";
import { notFound } from "next/navigation";
import EditPostForm from "@/components/editor/edit-post-form";
import StatusBadge from "@/components/posts/status-badge";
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
        <p role="alert" className="break-words text-sm text-danger">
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
    <section className="mx-auto flex w-full min-w-0 max-w-4xl flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 max-w-full flex-col gap-3">
          <Link
            href="/posts"
            className="self-start text-sm font-medium text-muted transition-colors hover:text-foreground"
          >
            ← Back to Posts
          </Link>
          <h1 className="break-words text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {post.title ?? "Untitled"}
          </h1>
        </div>
        <StatusBadge status={post.status} className="px-3 py-1.5" />
      </header>
      <EditPostForm key={`${post.id}-${post.status === "DRAFT"}`} post={post} />
    </section>
  );
}
