import { requirePermission } from "@/server/guard";
// %%IF ASSIGNEE%%
import { %%RES_CAMEL%%Service } from "@/server/resources";
// %%END%%
import { PageHeader } from "@/ui";
import { %%ONE_PASCAL%%Form } from "../form";

export const metadata = { title: "New %%ONE_LABEL_LOWER%%" };

export default async function New%%ONE_PASCAL%%Page() {
// %%IF ASSIGNEE%%
  const actor = await requirePermission("%%RES%%:create");
  const people = await %%RES_CAMEL%%Service.assignableUsers(actor);
// %%END%%
// %%IF !ASSIGNEE%%
  await requirePermission("%%RES%%:create");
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
