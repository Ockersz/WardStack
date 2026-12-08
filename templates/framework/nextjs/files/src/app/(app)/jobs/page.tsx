import Link from "next/link";
import { requirePermission } from "@/server/guard";
import { jobsService } from "@/server/services";
import { EmptyState, LinkButton, PageHeader, Table, TBody, Td, Text, TextLink, Th, THead, Tr } from "@/ui";
import { formatDateTime, formatPrice } from "@/wardstack/jobs";
import { can } from "@/wardstack/permissions";
import { StatusBadge } from "./status-badge";

export const metadata = { title: "Jobs" };

export default async function JobsPage() {
  const actor = await requirePermission("jobs:view");
  const [jobs, people] = await Promise.all([jobsService.list(actor), jobsService.assignableUsers(actor)]);
  const nameOf = new Map(people.map((p) => [p.id, p.name]));

  // Server component: check on the server so hidden UI is never sent to the browser.
  const newJob = can(actor, "jobs:create") ? (
    <LinkButton href="/jobs/new" LinkComponent={Link}>
      New job
    </LinkButton>
  ) : undefined;

  return (
    <>
      <PageHeader
        title="Jobs"
        description={can(actor, "jobs:view_all") ? "Every job in the system." : "Jobs assigned to you."}
        actions={newJob}
      />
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
                  <TextLink href={`/jobs/${job.id}`} LinkComponent={Link}>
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
