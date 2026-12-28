import { PLATFORM_REGISTRY } from "@/config/platforms";
import type { PostWithTargets } from "@/modules/posts/actions";
import StatusBadge from "@/components/posts/status-badge";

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
  // Targets whose external delete failed; only these offer "Remove from Hub only"
  failedDeleteTargetIds: readonly string[];
  onRemoveFromHub: (target: PostWithTargets["targets"][number]) => void;
};

export default function TargetApiInspector({
  targets,
  isBusy,
  onDeletePlatform,
  failedDeleteTargetIds,
  onRemoveFromHub,
}: TargetApiInspectorProps) {
  if (targets.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-border bg-background px-4 py-6 text-sm text-muted">
        No platform deliveries yet.
      </p>
    );
  }

  return (
    <ul className="flex min-w-0 flex-col gap-3">
      {targets.map((target) => (
        <li
          key={target.id}
          className="min-w-0 rounded-lg border border-border bg-background p-4"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-foreground">
                {PLATFORM_REGISTRY[target.platform].label}
              </span>
              <StatusBadge status={target.status} />
            </div>
            <div className="flex w-full flex-col gap-2 sm:ml-auto sm:w-auto sm:flex-row sm:flex-wrap sm:justify-end">
              {target.status === "PUBLISHED" &&
              failedDeleteTargetIds.includes(target.id) ? (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onRemoveFromHub(target)}
                  className="w-full rounded-md border border-border px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-border/50 sm:w-auto disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Remove from Hub only
                </button>
              ) : null}
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onDeletePlatform(target)}
                className="w-full rounded-md border border-danger/40 px-3 py-1.5 text-sm font-medium text-danger transition-colors hover:bg-danger/10 sm:w-auto disabled:cursor-not-allowed disabled:opacity-60"
              >
                {target.status === "PUBLISHED"
                  ? `Delete from ${PLATFORM_REGISTRY[target.platform].label}`
                  : "Remove platform"}
              </button>
            </div>
          </div>
          <dl className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
              <dt className="font-medium">External ID</dt>
              <dd className="break-all font-mono text-foreground">
                {target.externalId ?? "—"}
              </dd>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-1.5">
              <dt className="font-medium">Published at</dt>
              <dd className="text-foreground">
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
          {target.platform === "TELEGRAM" && target.status === "PUBLISHED" ? (
            <p className="mt-3 text-xs text-muted">
              Telegram does not let bots delete messages older than 2 days (48
              hours). After that, delete the message in Telegram first, then
              delete it here. If that fails, use &quot;Remove from Hub
              only&quot;.
            </p>
          ) : null}
          <details className="mt-4 border-t border-border pt-3">
            <summary className="cursor-pointer text-sm font-medium text-foreground">
              Raw API response
            </summary>
            <pre className="mt-3 max-w-full overflow-x-auto whitespace-pre rounded-md border border-border bg-surface p-3 font-mono text-xs text-muted">
              {JSON.stringify(target.apiResponse, null, 2)}
            </pre>
          </details>
        </li>
      ))}
    </ul>
  );
}
