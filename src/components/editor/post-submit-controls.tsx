import ErrorAlert from "@/components/editor/error-alert";
import type { SubmitIntent } from "@/modules/posts/schema";

type PostSubmitControlsProps = {
  canSaveDraft: boolean;
  canPublish: boolean;
  hasBanner: boolean;
  isSubmitting: boolean;
  submittingIntent: SubmitIntent | null;
  showPublishConfirmation: boolean;
  onShowPublishConfirmationChange: (show: boolean) => void;
  onConfirmPublish: () => void;
  error: string | null;
};

export default function PostSubmitControls({
  canSaveDraft,
  canPublish,
  hasBanner,
  isSubmitting,
  submittingIntent,
  showPublishConfirmation,
  onShowPublishConfirmationChange,
  onConfirmPublish,
  error,
}: PostSubmitControlsProps) {
  return (
    <>
      {error ? <ErrorAlert message={error} /> : null}
      <div className="flex flex-col justify-end gap-3 border-t border-border pt-5 sm:flex-row">
        <button
          type="submit"
          disabled={!canSaveDraft || isSubmitting}
          className="w-full rounded-md border border-border px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-border/50 sm:w-auto disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting
            ? submittingIntent === "publish"
              ? "Publishing..."
              : "Saving..."
            : "Save Draft"}
        </button>
        <button
          type="button"
          disabled={!canPublish || isSubmitting}
          onClick={() => onShowPublishConfirmationChange(true)}
          className="w-full rounded-md bg-primary px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-primary-hover sm:w-auto disabled:cursor-not-allowed disabled:opacity-60"
        >
          Publish Now
        </button>
      </div>

      {showPublishConfirmation ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="publish-confirmation-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-border bg-surface p-6 shadow-xl">
            <h2
              id="publish-confirmation-title"
              className="text-lg font-semibold text-foreground"
            >
              Publish this post now?
            </h2>
            <p className="mt-2 text-sm text-muted">
              This will immediately send the post to every enabled platform.
            </p>
            {/* Text-only posts are valid, but a forgotten banner is easy to miss: warn without adding a step. */}
            {!hasBanner ? (
              <p className="mt-3 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning">
                No banner attached — publish text-only?
              </p>
            ) : null}
            <div className="mt-6 flex flex-col-reverse justify-end gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => onShowPublishConfirmationChange(false)}
                className="w-full rounded-md border border-border px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-border/50 sm:w-auto"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!canPublish || isSubmitting}
                onClick={onConfirmPublish}
                className="w-full rounded-md bg-primary px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-primary-hover sm:w-auto disabled:cursor-not-allowed disabled:opacity-60"
              >
                Confirm Publish
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
