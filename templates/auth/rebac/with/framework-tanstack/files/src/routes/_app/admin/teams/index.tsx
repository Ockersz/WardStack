import { createFileRoute } from "@tanstack/react-router";
import { NewTeamForm } from "@/app/admin/team-forms";
import { loadTeamsPage } from "@/app/admin/teams.functions";
import { pageHead } from "@/app/head";
import { AppLink } from "@/app/navigation";
import { EmptyState, PageHeader, Stack, Table, TBody, Td, Text, TextLink, Th, THead, Tr } from "@/ui";

export const Route = createFileRoute("/_app/admin/teams/")({
  loader: () => loadTeamsPage(),
  head: pageHead("Teams"),
  component: TeamsPage,
});

function TeamsPage() {
  const { teams } = Route.useLoaderData();
  const names = (list: string[]) => (list.length ? list.join(", ") : "—");

  return (
    <Stack gap="lg">
      <PageHeader
        title="Teams"
        description="Relationship-based access. Roles decide what people may do; teams decide which jobs they see. Changes apply on each user's next request."
      />
      {teams.length === 0 ? (
        <EmptyState title="No teams" description="Without teams, people see only the jobs assigned to them (or every job, with jobs:view_all)." />
      ) : (
        <Table>
          <THead>
            <Tr>
              <Th>Team</Th>
              <Th>Leads</Th>
              <Th>Members</Th>
              <Th align="right">Shared jobs</Th>
            </Tr>
          </THead>
          <TBody>
            {teams.map((t) => (
              <Tr key={t.id}>
                <Td>
                  <TextLink href={`/admin/teams/${t.id}`} LinkComponent={AppLink}>
                    {t.name}
                  </TextLink>
                </Td>
                <Td>{names(t.leads)}</Td>
                <Td>{names(t.members)}</Td>
                <Td align="right">
                  <Text>{String(t.sharedJobs)}</Text>
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
      <NewTeamForm />
    </Stack>
  );
}
