import { Badge } from "@/ui";
import type { JobStatus } from "@/wardstack/contracts";
import type { Tone } from "@/wardstack/ui-contract";

const tone: Record<JobStatus, Tone> = { SCHEDULED: "info", COMPLETED: "warning", APPROVED: "success" };
const label: Record<JobStatus, string> = { SCHEDULED: "Scheduled", COMPLETED: "Completed", APPROVED: "Approved" };

export function StatusBadge({ status }: { status: JobStatus }) {
  return <Badge tone={tone[status]}>{label[status]}</Badge>;
}
