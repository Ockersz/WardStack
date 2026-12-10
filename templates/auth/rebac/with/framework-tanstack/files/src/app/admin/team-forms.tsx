import { useFormAction } from "@/app/navigation";
import type { FormState } from "@/server/form-state";
import { Alert, Button, Card, Checkbox, Field, Inline, Input, Select, Stack, Table, TBody, Td, Text, Th, THead, Tr } from "@/ui";
import { createTeamFn, deleteTeamFn, renameTeamFn, setTeamPeopleFn, shareJobFn, unshareJobFn } from "./teams.functions";

function Messages({ state }: { state: FormState }) {
  return (
    <>
      {state.error && <Alert tone="danger">{state.error}</Alert>}
      {state.success && <Alert tone="success">{state.success}</Alert>}
    </>
  );
}

export function NewTeamForm() {
  const [state, formAction, pending] = useFormAction((formData) => createTeamFn({ data: formData }));
  return (
    <Card title="New team" description="Leads see the jobs of their team's members. Everyone on a team sees the jobs shared with it.">
      <form action={formAction}>
        <Stack gap="md">
          <Messages state={state} />
          <Field label="Team name" htmlFor="team-name" error={state.fieldErrors?.name}>
            <Input id="team-name" name="name" required maxLength={80} defaultValue={state.values?.name} />
          </Field>
          <Inline>
            <Button type="submit" disabled={pending}>
              Create team
            </Button>
          </Inline>
        </Stack>
      </form>
    </Card>
  );
}

export function RenameTeamForm({ teamId, name }: { teamId: string; name: string }) {
  const [state, formAction, pending] = useFormAction((formData) => renameTeamFn({ data: formData }));
  return (
    <Card title="Name">
      <form action={formAction}>
        <input type="hidden" name="$teamId" value={teamId} />
        <Stack gap="md">
          <Messages state={state} />
          <Field label="Team name" htmlFor="team-rename" error={state.fieldErrors?.name}>
            <Input id="team-rename" name="name" required maxLength={80} defaultValue={state.values?.name ?? name} />
          </Field>
          <Inline>
            <Button type="submit" variant="secondary" disabled={pending}>
              Save name
            </Button>
          </Inline>
        </Stack>
      </form>
    </Card>
  );
}

export interface TeamPerson {
  id: string;
  name: string;
  email: string;
}

/**
 * One row per active member of the organization. The actor's own row is
 * read-only: its checkboxes are disabled and hidden inputs send its current
 * place, so saving never changes it (the service would refuse with a 403).
 */
export function TeamPeopleForm({
  teamId,
  people,
  leads,
  members,
  selfId,
}: {
  teamId: string;
  people: TeamPerson[];
  leads: string[];
  members: string[];
  selfId: string;
}) {
  const [state, formAction, pending] = useFormAction((formData) => setTeamPeopleFn({ data: formData }));
  return (
    <Card title="People" description="A lead sees every job assigned to the team's members. A person ticked as both is a lead.">
      <form action={formAction}>
        <input type="hidden" name="$teamId" value={teamId} />
        <Stack gap="md">
          <Messages state={state} />
          {state.fieldErrors?.leads && <Alert tone="danger">{state.fieldErrors.leads}</Alert>}
          {state.fieldErrors?.members && <Alert tone="danger">{state.fieldErrors.members}</Alert>}
          {/* Checkboxes keep their first defaultChecked: re-mount them when the saved people change. */}
          <Table key={`${leads.join(",")}|${members.join(",")}`}>
            <THead>
              <Tr>
                <Th>Person</Th>
                <Th align="center">Lead</Th>
                <Th align="center">Member</Th>
              </Tr>
            </THead>
            <TBody>
              {people.map((p) => {
                const isSelf = p.id === selfId;
                const isLead = leads.includes(p.id);
                const isMember = members.includes(p.id);
                return (
                  <Tr key={p.id}>
                    <Td>
                      <Stack gap="xs">
                        <Text weight="medium">{p.name}</Text>
                        <Text size="sm" tone="muted">
                          {isSelf ? "You cannot change your own place in a team." : p.email}
                        </Text>
                      </Stack>
                    </Td>
                    <Td align="center">
                      <Checkbox name="leads" value={p.id} defaultChecked={isLead} disabled={isSelf} aria-label={`${p.name} is a lead`} />
                      {isSelf && isLead ? <input type="hidden" name="leads" value={p.id} /> : null}
                    </Td>
                    <Td align="center">
                      <Checkbox name="members" value={p.id} defaultChecked={isMember} disabled={isSelf} aria-label={`${p.name} is a member`} />
                      {isSelf && isMember ? <input type="hidden" name="members" value={p.id} /> : null}
                    </Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
          <Inline>
            <Button type="submit" disabled={pending}>
              Save people
            </Button>
          </Inline>
        </Stack>
      </form>
    </Card>
  );
}

export function ShareJobForm({ teamId, jobs }: { teamId: string; jobs: { id: string; title: string }[] }) {
  const [state, formAction, pending] = useFormAction((formData) => shareJobFn({ data: formData }));
  if (jobs.length === 0) {
    return (
      <Text size="sm" tone="muted">
        Every job you can see is already shared with this team.
      </Text>
    );
  }
  return (
    <form action={formAction}>
      <input type="hidden" name="$teamId" value={teamId} />
      <Stack gap="sm">
        <Messages state={state} />
        <Field label="Share a job" htmlFor="share-job" error={state.fieldErrors?.jobId}>
          <Select id="share-job" name="jobId" required placeholder="Choose a job" options={jobs.map((j) => ({ value: j.id, label: j.title }))} />
        </Field>
        <Inline>
          <Button type="submit" variant="secondary" disabled={pending}>
            Share job
          </Button>
        </Inline>
      </Stack>
    </form>
  );
}

export function UnshareJobButton({ teamId, job }: { teamId: string; job: { id: string; title: string } }) {
  const [state, formAction, pending] = useFormAction((formData) => unshareJobFn({ data: formData }));
  return (
    <form action={formAction}>
      <input type="hidden" name="$teamId" value={teamId} />
      <input type="hidden" name="jobId" value={job.id} />
      <Inline gap="xs" align="end">
        <Button type="submit" variant="secondary" size="sm" disabled={pending} aria-label={`Stop sharing ${job.title}`}>
          Stop sharing
        </Button>
        {state.error ? (
          <Text size="sm" tone="danger">
            {state.error}
          </Text>
        ) : null}
      </Inline>
    </form>
  );
}

export function DeleteTeamButton({ teamId, name }: { teamId: string; name: string }) {
  const [state, formAction, pending] = useFormAction((formData) => deleteTeamFn({ data: formData }));
  return (
    <form action={formAction}>
      <input type="hidden" name="$teamId" value={teamId} />
      <Stack gap="sm">
        {state.error && <Alert tone="danger">{state.error}</Alert>}
        <Inline>
          <Button type="submit" variant="danger" disabled={pending} aria-label={`Delete team ${name}`}>
            Delete team
          </Button>
        </Inline>
      </Stack>
    </form>
  );
}
