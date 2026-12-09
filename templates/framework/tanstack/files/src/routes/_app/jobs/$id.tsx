import { createFileRoute } from "@tanstack/react-router";
import { JobForm } from "@/app/jobs/job-form";
import { JobWorkflow } from "@/app/jobs/job-workflow";
import { loadJobPage } from "@/app/jobs/jobs.functions";
import { StatusBadge } from "@/app/jobs/status-badge";
import { PageHeader, Stack } from "@/ui";
import { formatDateTime } from "@/wardstack/jobs";
import { brand } from "@/wardstack/theme";

export const Route = createFileRoute("/_app/jobs/$id")({
  loader: ({ params }) => loadJobPage({ data: params.id }),
  head: ({ loaderData }) => ({ meta: [{ title: `${loaderData?.job.title ?? "Job"} · ${brand.name}` }] }),
  component: JobPage,
});

function JobPage() {
  const { job, people } = Route.useLoaderData();
  return (
    <>
      <PageHeader
        title={job.title}
        description={`${job.customerName} · ${formatDateTime(job.scheduledFor)}`}
        actions={<StatusBadge status={job.status} />}
      />
      <Stack gap="lg">
        <JobWorkflow jobId={job.id} status={job.status} />
        <JobForm key={job.id} job={job} people={people} />
      </Stack>
    </>
  );
}
