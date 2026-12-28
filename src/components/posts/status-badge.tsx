type PostStatus = "DRAFT" | "PUBLISHED" | "PARTIAL" | "FAILED";
type PlatformTargetStatus = "PENDING" | "PUBLISHED" | "FAILED";

type StatusBadgeProps = {
  status: PostStatus | PlatformTargetStatus;
  className?: string;
};

type PlatformStatusChipProps = {
  label: string;
  status: PlatformTargetStatus;
  isDraft?: boolean;
};

type PlatformStatusDotProps = {
  status: PlatformTargetStatus;
};

const STATUS_CLASSES: Record<PostStatus | PlatformTargetStatus, string> = {
  DRAFT: "border-border bg-surface text-muted",
  PENDING: "border-warning/30 bg-warning/15 text-warning",
  PUBLISHED: "border-success/30 bg-success/15 text-success",
  PARTIAL: "border-warning/30 bg-warning/15 text-warning",
  FAILED: "border-danger/30 bg-danger/15 text-danger",
};

const STATUS_DOT_CLASSES: Record<PlatformTargetStatus, string> = {
  PENDING: "bg-warning",
  PUBLISHED: "bg-success",
  FAILED: "border border-danger/40 bg-danger",
};

export default function StatusBadge({
  status,
  className = "",
}: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium ${STATUS_CLASSES[status]} ${className}`}
    >
      {status}
    </span>
  );
}

export function PlatformStatusDot({ status }: PlatformStatusDotProps) {
  return (
    <span
      role="img"
      aria-label={`${status} status`}
      className={`size-1.5 shrink-0 rounded-full ${STATUS_DOT_CLASSES[status]}`}
    />
  );
}

export function PlatformStatusChip({
  label,
  status,
  isDraft = false,
}: PlatformStatusChipProps) {
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-background px-2 py-1 text-xs text-muted">
      <span
        aria-hidden="true"
        className={`size-1.5 shrink-0 rounded-full ${
          isDraft ? "bg-muted" : STATUS_DOT_CLASSES[status]
        }`}
      />
      <span className="min-w-0 truncate">{label}</span>
    </span>
  );
}
