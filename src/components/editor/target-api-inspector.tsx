import { PLATFORM_REGISTRY } from "@/config/platforms";
import type { PostWithTargets } from "@/modules/posts/actions";

const publishedAtFormatter = new Intl.DateTimeFormat("en", {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short",
});

type TargetApiInspectorProps = {
  targets: PostWithTargets["targets"];
  isBusy: boolean;
  onDeletePlatform: (target: PostWithTargets["targets"][number]) => void;
};

export default function TargetApiInspector({
  targets,
  isBusy,
  onDeletePlatform,
}: TargetApiInspectorProps) {
  if (targets.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-border bg-background px-4 py-6 text-sm text-muted">
        No platform deliveries yet.
      </p>
    );
  }

  return (
    <ul className="flex flex-col gap-3">
      {targets.map((target) => (
        <li
          key={target.id}
          className="rounded-lg border border-border bg-background p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                {PLATFORM_REGISTRY[target.platform].label}
              </span>
              <span className="rounded-full bg-border/50 px-2.5 py-1 text-xs font-medium text-foreground">
                {target.status}
              </span>
            </div>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onDeletePlatform(target)}
              className="rounded-md border border-danger/40 px-3 py-1.5 text-sm font-medium text-danger transition-colors hover:bg-danger/10 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {target.status === "PUBLISHED"
                ? `Delete from ${PLATFORM_REGISTRY[target.platform].label}`
                : "Remove platform"}
            </button>
          </div>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-muted">External ID</dt>
              <dd className="mt-1 break-all font-mono text-xs text-foreground">
                {target.externalId ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted">Published at</dt>
              <dd className="mt-1 text-foreground">
                {target.publishedAt ? (
                  <time dateTime={target.publishedAt.toISOString()}>
                    {publishedAtFormatter.format(target.publishedAt)}
                  </time>
                ) : (
                  "—"
                )}
              </dd>
            </div>
          </dl>
          <details className="mt-4 border-t border-border pt-3">
            <summary className="cursor-pointer text-sm font-medium text-foreground">
              Raw API response
            </summary>
            <div className="mt-3 overflow-x-auto rounded-md border border-border bg-surface p-3">
              <pre className="min-w-max whitespace-pre font-mono text-xs text-muted">
                {JSON.stringify(target.apiResponse, null, 2)}
              </pre>
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}
