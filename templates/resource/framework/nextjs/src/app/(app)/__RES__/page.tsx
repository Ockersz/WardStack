import Link from "next/link";
import { requirePermission } from "@/server/guard";
import { %%RES_CAMEL%%Service } from "@/server/resources";
import { %%LIST_UI_IMPORTS%% } from "@/ui";
import { can } from "@/wardstack/permissions";
import { %%LIST_KIT_IMPORTS%% } from "@/wardstack/resource-kit";

export const metadata = { title: "%%LABEL%%" };

export default async function %%RES_PASCAL%%Page() {
  const actor = await requirePermission("%%RES%%:view");
  const records = await %%RES_CAMEL%%Service.list(actor);
// %%IF ASSIGNEE%%
  const people = await %%RES_CAMEL%%Service.assignableUsers(actor);
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
// %%END%%

  // Server component: check on the server so hidden UI is never sent to the browser.
  const newButton = can(actor, "%%RES%%:create") ? (
    <LinkButton href="/%%RES%%/new" LinkComponent={Link}>
      New %%ONE_LABEL_LOWER%%
    </LinkButton>
  ) : undefined;

  return (
    <>
      <PageHeader
        title="%%LABEL%%"
// %%IF ASSIGNEE%%
        description={can(actor, "%%RES%%:view_all") ? "Every %%ONE_LABEL_LOWER%% in this organization." : "%%LABEL%% assigned to you."}
// %%END%%
// %%IF !ASSIGNEE%%
        description="Every %%ONE_LABEL_LOWER%% in this organization."
// %%END%%
        actions={newButton}
      />
      {records.length === 0 ? (
        <EmptyState title="No %%LABEL_LOWER%% yet" description="%%LABEL%% you can see will appear here." action={newButton} />
      ) : (
        <Table>
          <THead>
            <Tr>
%%LIST_HEADERS%%
            </Tr>
          </THead>
          <TBody>
            {records.map((record) => (
              <Tr key={record.id}>
%%LIST_CELLS%%
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
    </>
  );
}
