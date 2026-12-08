import { notFound } from "next/navigation";
import { requirePermission } from "@/server/guard";
import { jobsService } from "@/server/services";
import { PageHeader, Stack } from "@/ui";
import { NotFoundError } from "@/wardstack/errors";
import { formatDateTime } from "@/wardstack/jobs";
import { JobForm } from "../job-form";
import { JobWorkflow } from "../job-workflow";
import { StatusBadge } from "../status-badge";

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requirePermission("jobs:view");
  const job = await jobsService.get(actor, id).catch((e: unknown) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });
  const people = await jobsService.assignableUsers(actor);

  return (
    <>
      <PageHeader
        title={job.title}
        description={`${job.customerName} · ${formatDateTime(job.scheduledFor)}`}
        actions={<StatusBadge status={job.status} />}
      />
      <Stack gap="lg">
        <JobWorkflow jobId={job.id} status={job.status} />
        <JobForm job={job} people={people} />
      </Stack>
    </>
  );
}
