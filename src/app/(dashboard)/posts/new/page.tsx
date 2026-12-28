import Link from "next/link";
import CreatePostForm from "@/components/editor/create-post-form";

export default function NewPostPage() {
  return (
    <section className="mx-auto flex w-full min-w-0 max-w-4xl flex-col gap-6">
      <header className="flex min-w-0 flex-col gap-3">
        <Link
          href="/posts"
          className="self-start text-sm font-medium text-muted transition-colors hover:text-foreground"
        >
          ← Back to Posts
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          New Post
        </h1>
      </header>
      <CreatePostForm />
    </section>
  );
}
