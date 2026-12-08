import { requirePermission } from "@/server/guard";
import { jobsService } from "@/server/services";
import { PageHeader } from "@/ui";
import { JobForm } from "../job-form";

export const metadata = { title: "New job" };

export default async function NewJobPage() {
  const actor = await requirePermission("jobs:create");
  const people = await jobsService.assignableUsers(actor);
  return (
    <>
      <PageHeader title="New job" description="Schedule work and assign it to someone." />
      <JobForm people={people} />
    </>
  );
}
