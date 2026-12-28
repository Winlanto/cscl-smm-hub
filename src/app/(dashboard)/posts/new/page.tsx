import Link from "next/link";
import CreatePostForm from "@/components/editor/create-post-form";

export default function NewPostPage() {
  return (
    <section className="flex w-full min-w-0 flex-col gap-6">
      <div>
        <Link
          href="/posts"
          className="text-sm font-medium text-muted transition-colors hover:text-foreground"
        >
          &larr; Back to Posts
        </Link>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-foreground">
          New Post
        </h1>
      </div>
      <CreatePostForm />
    </section>
  );
}
