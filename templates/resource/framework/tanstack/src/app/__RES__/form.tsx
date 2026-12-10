import { useFormAction } from "@/app/navigation";
import type { %%ONE_PASCAL%%Record } from "@/resources/%%RES%%/definition";
import { %%ONE_PASCAL%%FormFields, use%%ONE_PASCAL%%FormAccess } from "@/resources/%%RES%%/form-fields";
import { Alert, Button, Stack } from "@/ui";
import { Can } from "@/wardstack/react/can";
import { create%%ONE_PASCAL%%Fn, delete%%ONE_PASCAL%%Fn, update%%ONE_PASCAL%%Fn } from "./%%RES%%.functions";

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
  const [state, formAction, pending] = useFormAction((formData) =>
    isNew ? create%%ONE_PASCAL%%Fn({ data: formData }) : update%%ONE_PASCAL%%Fn({ data: formData }),
  );

  return (
    <form action={formAction}>
      {record && <input type="hidden" name="$id" value={record.id} />}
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
  const [state, action, pending] = useFormAction(async (formData) => (confirmed() ? delete%%ONE_PASCAL%%Fn({ data: formData }) : {}));
  return (
    <Can do="%%RES%%:delete">
      <form action={action}>
        <input type="hidden" name="$id" value={id} />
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
