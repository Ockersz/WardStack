import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/app/head";
import { loadJobsPage } from "@/app/jobs/jobs.functions";
import { StatusBadge } from "@/app/jobs/status-badge";
import { AppLink } from "@/app/navigation";
import { EmptyState, LinkButton, PageHeader, Table, TBody, Td, Text, TextLink, Th, THead, Tr } from "@/ui";
import { formatDateTime, formatPrice } from "@/wardstack/jobs";

export const Route = createFileRoute("/_app/jobs/")({
  loader: () => loadJobsPage(),
  head: pageHead("Jobs"),
  component: JobsPage,
});

function JobsPage() {
  const { jobs, people, canCreate, viewAll } = Route.useLoaderData();
  const nameOf = new Map(people.map((p) => [p.id, p.name]));

  // Decided on the server (jobs:create): without it, the button is not rendered at all.
  const newJob = canCreate ? (
    <LinkButton href="/jobs/new" LinkComponent={AppLink}>
      New job
    </LinkButton>
  ) : undefined;

  return (
    <>
      <PageHeader title="Jobs" description={viewAll ? "Every job in the system." : "Jobs assigned to you."} actions={newJob} />
      {jobs.length === 0 ? (
        <EmptyState title="No jobs yet" description="Jobs you can see will appear here." action={newJob} />
      ) : (
        <Table>
          <THead>
            <Tr>
              <Th>Job</Th>
              <Th>Customer</Th>
              <Th>Scheduled</Th>
              <Th>Assignee</Th>
              <Th align="right">Price</Th>
              <Th>Status</Th>
            </Tr>
          </THead>
          <TBody>
            {jobs.map((job) => (
              <Tr key={job.id}>
                <Td>
                  <TextLink href={`/jobs/${job.id}`} LinkComponent={AppLink}>
                    {job.title}
                  </TextLink>
                </Td>
                <Td>{job.customerName}</Td>
                <Td>{formatDateTime(job.scheduledFor)}</Td>
                <Td>{job.assigneeId ? (nameOf.get(job.assigneeId) ?? "—") : <Text tone="muted">Unassigned</Text>}</Td>
                <Td align="right">{formatPrice(job.priceCents)}</Td>
                <Td>
                  <StatusBadge status={job.status} />
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
    </>
  );
}
