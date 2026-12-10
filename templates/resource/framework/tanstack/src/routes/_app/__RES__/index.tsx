import { createFileRoute } from "@tanstack/react-router";
import { load%%RES_PASCAL%%Page } from "@/app/%%RES%%/%%RES%%.functions";
import { pageHead } from "@/app/head";
// The LinkComponent handed to @/ui links (named Link, as in the Next.js template).
import { AppLink as Link } from "@/app/navigation";
import { %%LIST_UI_IMPORTS%% } from "@/ui";
import { %%LIST_KIT_IMPORTS%% } from "@/wardstack/resource-kit";

export const Route = createFileRoute("/_app/%%RES%%/")({
  loader: () => load%%RES_PASCAL%%Page(),
  head: pageHead("%%LABEL%%"),
  component: %%RES_PASCAL%%Page,
});

function %%RES_PASCAL%%Page() {
// %%IF ASSIGNEE%%
  const { records, people, canCreate, viewAll } = Route.useLoaderData();
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
// %%END%%
// %%IF !ASSIGNEE%%
  const { records, canCreate } = Route.useLoaderData();
// %%END%%

  // Decided on the server (%%RES%%:create): without it, the button is not rendered at all.
  const newButton = canCreate ? (
    <LinkButton href="/%%RES%%/new" LinkComponent={Link}>
      New %%ONE_LABEL_LOWER%%
    </LinkButton>
  ) : undefined;

  return (
    <>
      <PageHeader
        title="%%LABEL%%"
// %%IF ASSIGNEE%%
        description={viewAll ? "Every %%ONE_LABEL_LOWER%% in this organization." : "%%LABEL%% assigned to you."}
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
