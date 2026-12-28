import { getPosts } from "@/modules/posts/actions";
import Link from "next/link";
import ErrorAlert from "@/components/editor/error-alert";
import PostsList from "@/components/posts/posts-list";

export const dynamic = "force-dynamic";

export default async function PostsPage() {
  const result = await getPosts();

  return (
    <section className="flex w-full min-w-0 flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Posts
        </h1>
        <Link
          href="/posts/new"
          className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-primary-hover"
        >
          + New Post
        </Link>
      </header>

      {!result.success ? (
        <ErrorAlert message={result.error} />
      ) : (
        <PostsList posts={result.data} />
      )}
    </section>
  );
}
