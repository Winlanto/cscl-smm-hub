import { getPosts } from "@/modules/posts/actions";
import Link from "next/link";
import PostsList from "@/components/posts/posts-list";

export default async function PostsPage() {
  const result = await getPosts();

  return (
    <section className="flex w-full min-w-0 flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          Posts
        </h1>
        <Link
          href="/posts/new"
          className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-primary-hover"
        >
          New Post
        </Link>
      </header>

      {!result.success ? (
        <div
          role="alert"
          className="rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 break-words text-sm text-danger"
        >
          {result.error}
        </div>
      ) : (
        <PostsList posts={result.data} />
      )}
    </section>
  );
}
