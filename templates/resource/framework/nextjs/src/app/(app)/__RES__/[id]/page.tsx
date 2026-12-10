import { notFound } from "next/navigation";
import { requirePermission } from "@/server/guard";
import { %%RES_CAMEL%%Service } from "@/server/resources";
import { PageHeader } from "@/ui";
import { NotFoundError } from "@/wardstack/errors";
import { displayValue } from "@/wardstack/resource-kit";
import { %%ONE_PASCAL%%DeleteButton, %%ONE_PASCAL%%Form } from "../form";

export default async function %%ONE_PASCAL%%Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requirePermission("%%RES%%:view");
  const record = await %%RES_CAMEL%%Service.get(actor, id).catch((e: unknown) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });
// %%IF ASSIGNEE%%
  const people = await %%RES_CAMEL%%Service.assignableUsers(actor);
// %%END%%

  return (
    <>
      <PageHeader title={displayValue("%%TITLE_KIND%%", record.%%TITLE_FIELD%%)} description="%%ONE_LABEL%%" actions={<%%ONE_PASCAL%%DeleteButton id={record.id} />} />
// %%IF ASSIGNEE%%
      <%%ONE_PASCAL%%Form record={record} people={people} />
// %%END%%
// %%IF !ASSIGNEE%%
      <%%ONE_PASCAL%%Form record={record} />
// %%END%%
    </>
  );
}
