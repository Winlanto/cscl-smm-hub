import type { RefObject } from "react";

type BannerDialogProps = {
  ref: RefObject<HTMLDialogElement | null>;
  src: string;
};

// Opened with ref.current.showModal(); the native dialog handles Esc and focus
export default function BannerDialog({ ref, src }: BannerDialogProps) {
  return (
    <dialog
      ref={ref}
      aria-label="Banner preview"
      onClick={(event) => {
        // The image fills the dialog, so a click on the dialog itself is a backdrop click
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      className="m-auto max-h-none max-w-none overflow-hidden rounded-xl border border-border bg-surface p-0 shadow-xl backdrop:bg-background/80"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt="Full banner"
        className="block max-h-[85dvh] max-w-[90vw] object-contain"
      />
      <button
        type="button"
        aria-label="Close banner preview"
        onClick={(event) => event.currentTarget.closest("dialog")?.close()}
        className="absolute right-2 top-2 flex size-10 items-center justify-center rounded-md border border-border bg-background/80 text-foreground transition-colors hover:bg-background"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          className="size-5"
        >
          <path
            d="m6 6 12 12M18 6 6 18"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
      </button>
    </dialog>
  );
}
