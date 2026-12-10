import Link from "next/link";
import { teamService } from "@/server/authz";
import { requirePermission } from "@/server/guard";
import { EmptyState, PageHeader, Stack, Table, TBody, Td, Text, TextLink, Th, THead, Tr } from "@/ui";
import { NewTeamForm } from "./team-forms";

export const metadata = { title: "Teams" };

export default async function TeamsPage() {
  const actor = await requirePermission("roles:manage");
  const [teams, people] = await Promise.all([teamService.list(actor), teamService.people(actor)]);
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  const names = (ids: string[]) => (ids.length ? ids.map((id) => nameOf.get(id) ?? "Former member").join(", ") : "—");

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
                  <TextLink href={`/admin/teams/${t.id}`} LinkComponent={Link}>
                    {t.name}
                  </TextLink>
                </Td>
                <Td>{names(t.leads)}</Td>
                <Td>{names(t.members)}</Td>
                <Td align="right">
                  <Text>{String(t.sharedJobIds.length)}</Text>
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
