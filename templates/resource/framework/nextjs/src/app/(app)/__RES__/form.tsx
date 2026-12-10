"use client";

import { useActionState } from "react";
import type { %%ONE_PASCAL%%Record } from "@/resources/%%RES%%/definition";
import { %%ONE_PASCAL%%FormFields, use%%ONE_PASCAL%%FormAccess } from "@/resources/%%RES%%/form-fields";
import type { FormState } from "@/server/form-state";
import { Alert, Button, Stack } from "@/ui";
import { Can } from "@/wardstack/react/can";
import { create%%ONE_PASCAL%%Action, delete%%ONE_PASCAL%%Action, update%%ONE_PASCAL%%Action } from "./actions";

/** One form for every role: fields the user may not change are disabled (the service rejects them anyway). */
export function %%ONE_PASCAL%%Form({
  record,
// %%IF ASSIGNEE%%
  people,
// %%END%%
}: {
  record?: %%ONE_PASCAL%%Record;
// %%IF ASSIGNEE%%
  people: { id: string; name: string }[];
// %%END%%
}) {
  const isNew = !record;
  const { canSubmit } = use%%ONE_PASCAL%%FormAccess(isNew);
  const action = isNew ? create%%ONE_PASCAL%%Action : update%%ONE_PASCAL%%Action.bind(null, record.id);
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});

  return (
    <form action={formAction}>
      <Stack gap="lg">
        {state.error && <Alert tone="danger">{state.error}</Alert>}
        {state.success && <Alert tone="success">{state.success}</Alert>}
        {/* Keyed on the saved record: after a save, inputs (checkboxes too) start from the new values. */}
        <%%ONE_PASCAL%%FormFields
          key={record ? new Date(record.updatedAt).getTime() : "new"}
          record={record}
// %%IF ASSIGNEE%%
          people={people}
// %%END%%
          values={state.values}
          errors={state.fieldErrors}
        />
        {canSubmit && (
          <div>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : isNew ? "Create %%ONE_LABEL_LOWER%%" : "Save changes"}
            </Button>
          </div>
        )}
      </Stack>
    </form>
  );
}

const confirmed = () => window.confirm("Delete this %%ONE_LABEL_LOWER%%? This cannot be undone.");

/**
 * Delete, after a confirmation. <Can> hides it; the service enforces %%RES%%:delete.
 * The confirmation is asked inside the action, not in onSubmit: React replays a form
 * submitted before hydration by calling the action only, so onSubmit would be skipped.
 */
export function %%ONE_PASCAL%%DeleteButton({ id }: { id: string }) {
  const [state, action, pending] = useActionState<FormState>(
    async (prev) => (confirmed() ? delete%%ONE_PASCAL%%Action(id, prev) : prev),
    {},
  );
  return (
    <Can do="%%RES%%:delete">
      <form action={action}>
        <Stack gap="sm">
          {state.error && <Alert tone="danger">{state.error}</Alert>}
          <div>
            <Button type="submit" variant="danger" disabled={pending}>
              Delete %%ONE_LABEL_LOWER%%
            </Button>
          </div>
        </Stack>
      </form>
    </Can>
  );
}
