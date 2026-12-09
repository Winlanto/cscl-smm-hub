"use client";

import { useRouter } from "next/navigation";
import {
  type ChangeEvent,
  type FormEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPost, getPresignedUploadUrl } from "@/modules/posts/actions";
import { POST_CATEGORIES } from "@/modules/posts/schema";
import {
  detectImageMimeFromBytes,
  isAllowedImageMime,
  isValidImageSize,
} from "@/services/storage/media";

export default function CreatePostForm() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);
  const fileSelectionIdRef = useRef(0);
  const [title, setTitle] = useState("");
  const [category, setCategory] =
    useState<(typeof POST_CATEGORIES)[number]>("ANNOUNCEMENTS");
  const [content, setContent] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(
    () => () => {
      fileSelectionIdRef.current += 1;
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    },
    [],
  );

  const clearSelectedFile = () => {
    fileSelectionIdRef.current += 1;
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setFile(null);
    setPreviewUrl(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const selectedFile = event.target.files?.[0];
    if (!selectedFile) return;

    const selectionId = ++fileSelectionIdRef.current;
    let validationError: string | null = null;

    if (!isAllowedImageMime(selectedFile.type)) {
      validationError = "Choose a PNG or JPEG image.";
    } else if (!isValidImageSize(selectedFile.size)) {
      validationError = "Image must be between 1 byte and 5 MB.";
    } else {
      try {
        const bytes = new Uint8Array(
          await selectedFile.slice(0, 8).arrayBuffer(),
        );
        if (selectionId !== fileSelectionIdRef.current) return;
        if (detectImageMimeFromBytes(bytes) !== selectedFile.type) {
          validationError =
            "The selected file does not match its PNG/JPEG type.";
        }
      } catch {
        if (selectionId !== fileSelectionIdRef.current) return;
        validationError = "Could not read the selected image.";
      }
    }

    if (selectionId !== fileSelectionIdRef.current) return;

    if (validationError) {
      clearSelectedFile();
      setError(validationError);
      return;
    }

    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    const nextPreviewUrl = URL.createObjectURL(selectedFile);
    previewUrlRef.current = nextPreviewUrl;
    setFile(selectedFile);
    setPreviewUrl(nextPreviewUrl);
    setError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const mediaUrls: string[] = [];
      if (file) {
        const uploadResult = await getPresignedUploadUrl({
          contentType: file.type,
          contentLength: file.size,
        });
        if (!uploadResult.success || !uploadResult.data) {
          setError(
            uploadResult.error ??
              "Could not prepare the image upload. Please try again.",
          );
          return;
        }

        const uploadResponse = await fetch(uploadResult.data.putUrl, {
          method: "PUT",
          headers: { "Content-Type": file.type },
          body: file,
          signal: AbortSignal.timeout(10000),
        });
        if (!uploadResponse.ok) {
          setError("Image upload failed. Please try again.");
          return;
        }
        mediaUrls.push(uploadResult.data.publicUrl);
      }

      const createResult = await createPost({
        title: title.trim(),
        category,
        content: content.trim(),
        mediaUrls,
      });
      if (!createResult.success || !createResult.data) {
        setError(
          createResult.error ?? "Could not create the post. Please try again.",
        );
        return;
      }

      router.push("/posts");
    } catch {
      setError(
        file
          ? "Image upload or post creation failed. Check your connection and try again."
          : "Post creation failed. Check your connection and try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-5 rounded-xl border border-border bg-surface p-5 sm:p-6"
    >
      {error ? (
        <div
          role="alert"
          className="rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger"
        >
          {error}
        </div>
      ) : null}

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
          onChange={(event) => setTitle(event.target.value)}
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
            if (selectedCategory) setCategory(selectedCategory);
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

      <div className="flex flex-col gap-2">
        <label
          htmlFor="post-content"
          className="text-sm font-medium text-foreground"
        >
          Content
        </label>
        <textarea
          id="post-content"
          name="content"
          required
          maxLength={5000}
          rows={10}
          value={content}
          onChange={(event) => setContent(event.target.value)}
          className="resize-y rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary"
        />
        <span className="text-right text-xs text-muted tabular-nums">
          {content.length}/5000
        </span>
      </div>

      <div className="flex flex-col gap-3">
        <label
          htmlFor="post-image"
          className="text-sm font-medium text-foreground"
        >
          Banner image (optional, PNG or JPEG up to 5 MB)
        </label>
        <input
          ref={fileInputRef}
          id="post-image"
          name="image"
          type="file"
          accept="image/png,image/jpeg"
          onChange={handleFileChange}
          className="text-sm text-muted file:mr-3 file:rounded-md file:border-0 file:bg-border file:px-3 file:py-2 file:font-medium file:text-foreground"
        />
        {previewUrl ? (
          <div className="flex flex-wrap items-start gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt="Selected banner preview"
              className="h-32 w-full rounded-md border border-border object-cover sm:w-48"
            />
            <button
              type="button"
              onClick={() => {
                clearSelectedFile();
                setError(null);
              }}
              className="rounded-md border border-border px-3 py-2 text-sm font-medium text-muted transition-colors hover:bg-border/50 hover:text-foreground"
            >
              Remove image
            </button>
          </div>
        ) : null}
      </div>

      <div className="flex justify-end border-t border-border pt-5">
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting ? "Creating..." : "Create Post"}
        </button>
      </div>
    </form>
  );
}
