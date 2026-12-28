import type { PostCategory } from "@/generated/prisma/enums";
import { POST_CATEGORIES } from "@/config/platforms";

type PostDetailsFieldsProps = {
  title: string;
  category: PostCategory;
  onTitleChange: (title: string) => void;
  onCategoryChange: (category: PostCategory) => void;
  isSponsored: boolean;
  onSponsoredChange: (isSponsored: boolean) => void;
  isSubmitting?: boolean;
};

export default function PostDetailsFields({
  title,
  category,
  onTitleChange,
  onCategoryChange,
  isSponsored,
  onSponsoredChange,
  isSubmitting = false,
}: PostDetailsFieldsProps) {
  return (
    <>
      <div className="flex min-w-0 flex-col gap-2">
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
          className="h-10 w-full min-w-0 rounded-md border border-border bg-background px-3 py-0 text-sm text-foreground outline-none focus:border-primary"
        />
        <span className="text-right text-xs text-muted tabular-nums">
          {title.length}/100
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <div className="flex min-w-0 flex-col gap-2">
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
          disabled={isSubmitting}
          onChange={(event) => {
            const selectedCategory = POST_CATEGORIES.find(
              (postCategory) => postCategory.key === event.target.value,
            );
            if (selectedCategory) onCategoryChange(selectedCategory.key);
          }}
          className="h-10 w-full min-w-0 rounded-md border border-border bg-background px-3 py-0 text-sm text-foreground outline-none focus:border-primary"
        >
          {POST_CATEGORIES.map((postCategory) => (
            <option
              key={postCategory.key}
              value={postCategory.key}
              disabled={postCategory.archived}
            >
              {postCategory.label}
              {postCategory.archived ? " (archived)" : ""}
            </option>
          ))}
        </select>
        </div>
        <label className="flex h-10 items-center gap-2 rounded-md border border-border bg-background px-3 py-0 text-sm text-foreground">
          <input
            type="checkbox"
            checked={isSponsored}
            disabled={isSubmitting}
            onChange={(event) => onSponsoredChange(event.target.checked)}
            className="h-4 w-4 accent-primary"
          />
          Mark as sponsored
        </label>
      </div>
    </>
  );
}
