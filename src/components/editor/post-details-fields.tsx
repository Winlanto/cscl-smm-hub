import type { PostCategory } from "@/generated/prisma/enums";
import { POST_CATEGORIES } from "@/config/platforms";

type PostDetailsFieldsProps = {
  title: string;
  category: PostCategory;
  onTitleChange: (title: string) => void;
  onCategoryChange: (category: PostCategory) => void;
  isSponsored: boolean;
  onSponsoredChange: (isSponsored: boolean) => void;
  isLocked?: boolean;
  isSubmitting?: boolean;
};

export default function PostDetailsFields({
  title,
  category,
  onTitleChange,
  onCategoryChange,
  isSponsored,
  onSponsoredChange,
  isLocked = false,
  isSubmitting = false,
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

      <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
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
          disabled={isLocked || isSubmitting}
          onChange={(event) => {
            const selectedCategory = POST_CATEGORIES.find(
              (postCategory) => postCategory.key === event.target.value,
            );
            if (selectedCategory) onCategoryChange(selectedCategory.key);
          }}
          className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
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
        <label className="flex min-h-10 items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground">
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
