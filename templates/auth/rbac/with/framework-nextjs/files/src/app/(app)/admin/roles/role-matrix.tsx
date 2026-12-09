"use client";

import { useActionState } from "react";
import type { FormState } from "@/server/form-state";
import { Alert, Button, Checkbox, Stack, Table, TBody, Td, Text, Th, THead, Tr } from "@/ui";
import type { RoleSummary } from "@/wardstack/contracts";
import { saveMatrixAction } from "./actions";

export function RoleMatrix({
  roles,
  permissions,
  grants,
}: {
  roles: RoleSummary[];
  permissions: { slug: string; description: string }[];
  grants: Record<string, string[]>;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(saveMatrixAction, {});

  return (
    <form action={formAction}>
      <Stack gap="md">
        {state.error && <Alert tone="danger">{state.error}</Alert>}
        {state.success && <Alert tone="success">{state.success}</Alert>}
        {roles
          .filter((r) => !r.locked)
          .map((r) => (
            <input key={r.name} type="hidden" name="role" value={r.name} />
          ))}
        {/* Keyed by the saved grants: after a save the checkboxes start again from the
            server's data (UI kits with stateful checkboxes ignore a changed defaultChecked). */}
        <Table key={JSON.stringify(grants)}>
          <THead>
            <Tr>
              <Th>Permission</Th>
              {roles.map((r) => (
                <Th key={r.name} align="center">
                  {r.locked ? `${r.name} (all)` : r.name}
                </Th>
              ))}
            </Tr>
          </THead>
          <TBody>
            {permissions.map((p) => (
              <Tr key={p.slug}>
                <Td>
                  <Stack gap="xs">
                    <Text mono weight="medium">
                      {p.slug}
                    </Text>
                    <Text tone="muted">{p.description}</Text>
                  </Stack>
                </Td>
                {roles.map((r) => (
                  <Td key={r.name} align="center">
                    <Checkbox
                      name={r.locked ? undefined : "grant"}
                      value={`${r.name}::${p.slug}`}
                      defaultChecked={grants[r.name]?.includes(p.slug)}
                      disabled={r.locked}
                      aria-label={`${r.name}: ${p.slug}`}
                    />
                  </Td>
                ))}
              </Tr>
            ))}
          </TBody>
        </Table>
        <div>
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save permissions"}
          </Button>
        </div>
      </Stack>
    </form>
  );
}
