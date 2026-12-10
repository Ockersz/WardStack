import { notFound } from "next/navigation";
import { teamService } from "@/server/authz";
import { requirePermission } from "@/server/guard";
import { jobsService } from "@/server/services";
import { Button, Card, PageHeader, Stack, Table, TBody, Td, Text, Th, THead, Tr } from "@/ui";
import { NotFoundError } from "@/wardstack/errors";
import { deleteTeamAction, unshareJobAction } from "../actions";
import { RenameTeamForm, ShareJobForm, TeamPeopleForm } from "../team-forms";

export default async function TeamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requirePermission("roles:manage");
  const team = await teamService.get(actor, id).catch((e: unknown) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });
  // Only jobs this actor can see are offered for sharing, or shown by title.
  const [people, jobs] = await Promise.all([teamService.people(actor), jobsService.list(actor)]);
  const titleOf = new Map(jobs.map((j) => [j.id, j.title]));
  const shareable = jobs.filter((j) => !team.sharedJobIds.includes(j.id)).map((j) => ({ id: j.id, title: j.title }));
  const inTeam = team.leads.includes(actor.userId) || team.members.includes(actor.userId);

  return (
    <Stack gap="lg">
      <PageHeader title={team.name} description="Leads see the jobs of the team's members. Everyone on the team sees the jobs shared with it." />
      <TeamPeopleForm teamId={team.id} people={people} leads={team.leads} members={team.members} selfId={actor.userId} />
      <Card title="Shared jobs" description="Everyone on the team, leads included, can see these jobs. What they may do with them still depends on their role.">
        <Stack gap="md">
          {team.sharedJobIds.length === 0 ? (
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
                {team.sharedJobIds.map((jobId) => {
                  const title = titleOf.get(jobId) ?? "A job you cannot see";
                  return (
                    <Tr key={jobId}>
                      <Td>{title}</Td>
                      <Td align="right">
                        <form action={unshareJobAction}>
                          <input type="hidden" name="teamId" value={team.id} />
                          <input type="hidden" name="jobId" value={jobId} />
                          <Button type="submit" variant="secondary" size="sm" aria-label={`Stop sharing ${title}`}>
                            Stop sharing
                          </Button>
                        </form>
                      </Td>
                    </Tr>
                  );
                })}
              </TBody>
            </Table>
          )}
          <ShareJobForm teamId={team.id} jobs={shareable} />
        </Stack>
      </Card>
      <RenameTeamForm teamId={team.id} name={team.name} />
      <Card title="Delete team" description="Its members lose the access the team gave them on their next request.">
        {inTeam ? (
          <Text tone="muted">You cannot delete a team you belong to.</Text>
        ) : (
          <form action={deleteTeamAction}>
            <input type="hidden" name="teamId" value={team.id} />
            <Button type="submit" variant="danger" aria-label={`Delete team ${team.name}`}>
              Delete team
            </Button>
          </form>
        )}
      </Card>
    </Stack>
  );
}
