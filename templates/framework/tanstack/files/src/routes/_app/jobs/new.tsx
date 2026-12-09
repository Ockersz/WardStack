import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/app/head";
import { JobForm } from "@/app/jobs/job-form";
import { loadNewJobPage } from "@/app/jobs/jobs.functions";
import { PageHeader } from "@/ui";

export const Route = createFileRoute("/_app/jobs/new")({
  loader: () => loadNewJobPage(),
  head: pageHead("New job"),
  component: NewJobPage,
});

function NewJobPage() {
  const { people } = Route.useLoaderData();
  return (
    <>
      <PageHeader title="New job" description="Schedule work and assign it to someone." />
      <JobForm people={people} />
    </>
  );
}
