import { Badge } from "@/components/ui/badge";
import type { QuotaResult } from "@/server/domain/quota";

export function QuotaStatusBadge({
  quota,
  hasDeadline,
}: {
  quota: QuotaResult;
  hasDeadline: boolean;
}) {
  if (!hasDeadline) return <Badge variant="outline">No deadline</Badge>;
  if (quota.overdue) return <Badge variant="destructive">Overdue</Badge>;
  const s = quota.status;
  if (s.kind === "on_track") return <Badge variant="secondary">On track</Badge>;
  return (
    <Badge variant={s.kind === "behind" ? "destructive" : "secondary"}>
      {s.kind === "behind" ? "Behind" : "Ahead"} {s.days} {s.days === 1 ? "day" : "days"}
    </Badge>
  );
}
