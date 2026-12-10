import { createFileRoute } from "@tanstack/react-router";
import { DeleteTeamButton, RenameTeamForm, ShareJobForm, TeamPeopleForm, UnshareJobButton } from "@/app/admin/team-forms";
import { loadTeamPage } from "@/app/admin/teams.functions";
import { Card, PageHeader, Stack, Table, TBody, Td, Text, Th, THead, Tr } from "@/ui";
import { brand } from "@/wardstack/theme";

export const Route = createFileRoute("/_app/admin/teams/$id")({
  loader: ({ params }) => loadTeamPage({ data: params.id }),
  head: ({ loaderData }) => ({ meta: [{ title: `${loaderData?.team.name ?? "Team"} · ${brand.name}` }] }),
  component: TeamPage,
});

function TeamPage() {
  const { team, sharedJobs, shareable, people, selfId, inTeam } = Route.useLoaderData();

  return (
    <Stack gap="lg">
      <PageHeader title={team.name} description="Leads see the jobs of the team's members. Everyone on the team sees the jobs shared with it." />
      <TeamPeopleForm key={team.id} teamId={team.id} people={people} leads={team.leads} members={team.members} selfId={selfId} />
      <Card title="Shared jobs" description="Everyone on the team, leads included, can see these jobs. What they may do with them still depends on their role.">
        <Stack gap="md">
          {sharedJobs.length === 0 ? (
            <Text tone="muted">No jobs are shared with this team.</Text>
          ) : (
            <Table>
              <THead>
                <Tr>
                  <Th>Job</Th>
                  <Th align="right">Actions</Th>
                </Tr>
              </THead>
              <TBody>
                {sharedJobs.map((job) => (
                  <Tr key={job.id}>
                    <Td>{job.title}</Td>
                    <Td align="right">
                      <UnshareJobButton teamId={team.id} job={job} />
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
          <ShareJobForm teamId={team.id} jobs={shareable} />
        </Stack>
      </Card>
      <RenameTeamForm teamId={team.id} name={team.name} />
      <Card title="Delete team" description="Its members lose the access the team gave them on their next request.">
        {inTeam ? <Text tone="muted">You cannot delete a team you belong to.</Text> : <DeleteTeamButton teamId={team.id} name={team.name} />}
      </Card>
    </Stack>
  );
}
