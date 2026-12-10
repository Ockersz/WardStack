import { createFileRoute } from "@tanstack/react-router";
import { %%ONE_PASCAL%%Form } from "@/app/%%RES%%/form";
import { loadNew%%ONE_PASCAL%%Page } from "@/app/%%RES%%/%%RES%%.functions";
import { pageHead } from "@/app/head";
import { PageHeader } from "@/ui";

export const Route = createFileRoute("/_app/%%RES%%/new")({
  loader: () => loadNew%%ONE_PASCAL%%Page(),
  head: pageHead("New %%ONE_LABEL_LOWER%%"),
  component: New%%ONE_PASCAL%%Page,
});

function New%%ONE_PASCAL%%Page() {
// %%IF ASSIGNEE%%
  const { people } = Route.useLoaderData();
// %%END%%
  return (
    <>
      <PageHeader title="New %%ONE_LABEL_LOWER%%" />
// %%IF ASSIGNEE%%
      <%%ONE_PASCAL%%Form people={people} />
// %%END%%
// %%IF !ASSIGNEE%%
      <%%ONE_PASCAL%%Form />
// %%END%%
    </>
  );
}
