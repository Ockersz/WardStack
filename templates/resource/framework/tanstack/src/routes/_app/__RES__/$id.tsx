import { createFileRoute } from "@tanstack/react-router";
import { %%ONE_PASCAL%%DeleteButton, %%ONE_PASCAL%%Form } from "@/app/%%RES%%/form";
import { load%%ONE_PASCAL%%Page } from "@/app/%%RES%%/%%RES%%.functions";
import { PageHeader } from "@/ui";
import { displayValue } from "@/wardstack/resource-kit";
import { brand } from "@/wardstack/theme";

export const Route = createFileRoute("/_app/%%RES%%/$id")({
  loader: ({ params }) => load%%ONE_PASCAL%%Page({ data: params.id }),
  head: ({ loaderData }) => ({
    meta: [{ title: `${loaderData ? displayValue("%%TITLE_KIND%%", loaderData.record.%%TITLE_FIELD%%) : "%%ONE_LABEL%%"} · ${brand.name}` }],
  }),
  component: %%ONE_PASCAL%%Page,
});

function %%ONE_PASCAL%%Page() {
// %%IF ASSIGNEE%%
  const { record, people } = Route.useLoaderData();
// %%END%%
// %%IF !ASSIGNEE%%
  const { record } = Route.useLoaderData();
// %%END%%
  return (
    <>
      <PageHeader title={displayValue("%%TITLE_KIND%%", record.%%TITLE_FIELD%%)} description="%%ONE_LABEL%%" actions={<%%ONE_PASCAL%%DeleteButton id={record.id} />} />
// %%IF ASSIGNEE%%
      <%%ONE_PASCAL%%Form key={record.id} record={record} people={people} />
// %%END%%
// %%IF !ASSIGNEE%%
      <%%ONE_PASCAL%%Form key={record.id} record={record} />
// %%END%%
    </>
  );
}
