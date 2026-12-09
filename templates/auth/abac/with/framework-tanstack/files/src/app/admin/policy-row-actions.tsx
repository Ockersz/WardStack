import { useFormAction } from "@/app/navigation";
import { Button, Inline, Text } from "@/ui";
import { deletePolicyFn, setPolicyActiveFn } from "./policies.functions";

/** Activate/Deactivate and Delete for one unlocked policy. The service refuses locked ones (403). */
export function PolicyRowActions({ policy }: { policy: { id: string; name: string; isActive: boolean } }) {
  const [toggleState, toggle, toggling] = useFormAction((formData) => setPolicyActiveFn({ data: formData }));
  const [deleteState, remove, deleting] = useFormAction((formData) => deletePolicyFn({ data: formData }));
  const error = toggleState.error ?? deleteState.error;

  return (
    <Inline gap="xs" align="end" wrap>
      <form action={toggle}>
        <input type="hidden" name="id" value={policy.id} />
        <input type="hidden" name="isActive" value={policy.isActive ? "false" : "true"} />
        <Button
          type="submit"
          variant="secondary"
          size="sm"
          disabled={toggling || deleting}
          aria-label={`${policy.isActive ? "Deactivate" : "Activate"} ${policy.name}`}
        >
          {policy.isActive ? "Deactivate" : "Activate"}
        </Button>
      </form>
      <form action={remove}>
        <input type="hidden" name="id" value={policy.id} />
        <Button type="submit" variant="danger" size="sm" disabled={toggling || deleting} aria-label={`Delete ${policy.name}`}>
          Delete
        </Button>
      </form>
      {error ? (
        <Text size="sm" tone="danger">
          {error}
        </Text>
      ) : null}
    </Inline>
  );
}
