import { Alert, Button, Card, Inline, Stack, Text } from "@/ui";
import type { JobStatus } from "@/wardstack/contracts";
import { Can } from "@/wardstack/react/can";
import { useFormAction } from "../navigation";
import { approveJobFn, completeJobFn } from "./jobs.functions";

/** Complete / approve buttons. <Can> hides them; the service enforces the same rules. */
export function JobWorkflow({ jobId, status }: { jobId: string; status: JobStatus }) {
  const [completeState, complete, completing] = useFormAction((formData) => completeJobFn({ data: formData }));
  const [approveState, approve, approving] = useFormAction((formData) => approveJobFn({ data: formData }));
  const state = approveState.error || approveState.success ? approveState : completeState;

  const next =
    status === "SCHEDULED" ? (
      <Can do="jobs:complete" fallback={<Text tone="muted">Waiting for the assignee to complete it.</Text>}>
        <form action={complete}>
          <input type="hidden" name="$jobId" value={jobId} />
          <Button type="submit" disabled={completing}>
            Mark as completed
          </Button>
        </form>
      </Can>
    ) : status === "COMPLETED" ? (
      <Can do="jobs:approve" fallback={<Text tone="muted">Waiting for a supervisor to approve it.</Text>}>
        <form action={approve}>
          <input type="hidden" name="$jobId" value={jobId} />
          <Button type="submit" disabled={approving}>
            Approve job
          </Button>
        </form>
      </Can>
    ) : (
      <Text tone="muted">Approved. No further steps.</Text>
    );

  return (
    <Card title="Workflow" description="Scheduled → Completed → Approved">
      <Stack gap="sm">
        {state.error && <Alert tone="danger">{state.error}</Alert>}
        {state.success && <Alert tone="success">{state.success}</Alert>}
        <Inline>{next}</Inline>
      </Stack>
    </Card>
  );
}
