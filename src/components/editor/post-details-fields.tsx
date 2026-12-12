import { POST_CATEGORIES } from "@/modules/posts/schema";
import type { PostCategory } from "@/generated/prisma/enums";

type PostDetailsFieldsProps = {
  title: string;
  category: PostCategory;
  onTitleChange: (title: string) => void;
  onCategoryChange: (category: PostCategory) => void;
};

export default function PostDetailsFields({
  title,
  category,
  onTitleChange,
  onCategoryChange,
}: PostDetailsFieldsProps) {
  return (
    <>
      <div className="flex flex-col gap-2">
        <label
          htmlFor="post-title"
          className="text-sm font-medium text-foreground"
        >
          Title
        </label>
        <input
          id="post-title"
          name="title"
          type="text"
          required
          maxLength={100}
          value={title}
          onChange={(event) => onTitleChange(event.target.value)}
          className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
        />
        <span className="text-right text-xs text-muted tabular-nums">
          {title.length}/100
        </span>
      </div>

      <div className="flex flex-col gap-2">
        <label
          htmlFor="post-category"
          className="text-sm font-medium text-foreground"
        >
          Category
        </label>
        <select
          id="post-category"
          name="category"
          value={category}
          onChange={(event) => {
            const selectedCategory = POST_CATEGORIES.find(
              (postCategory) => postCategory === event.target.value,
            );
            if (selectedCategory) onCategoryChange(selectedCategory);
          }}
          className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
        >
          {POST_CATEGORIES.map((postCategory) => (
            <option key={postCategory} value={postCategory}>
              {postCategory}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}
