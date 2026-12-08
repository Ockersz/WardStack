"use client";

import { useActionState } from "react";
import type { FormState } from "@/server/form-state";
import { Alert, Button, Card, Checkbox, Field, Fieldset, Grid, Input, Select, Stack, Text } from "@/ui";
import { createPolicyAction } from "./actions";

const ROWS = [0, 1, 2];
const OP_LABELS: Record<string, string> = {
  eq: "equals",
  neq: "does not equal",
  gte: "is at least",
  lte: "is at most",
  in: "is one of (comma-separated)",
  includes: "includes",
};

export function PolicyForm({
  permissions,
  fields,
  ops,
}: {
  permissions: { slug: string; description: string }[];
  fields: readonly string[];
  ops: readonly string[];
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(createPolicyAction, {});
  const err = (k: string) => state.fieldErrors?.[k];

  return (
    <Card title="New policy" description="Allow or deny permissions to everyone whose attributes match ALL conditions. Deny wins over allow.">
      <form action={formAction}>
        <Stack gap="md">
          {state.error && <Alert tone="danger">{state.error}</Alert>}
          {state.success && <Alert tone="success">{state.success}</Alert>}
          <Grid cols={3}>
            <Field label="Name" htmlFor="policy-name" error={err("name")}>
              <Input id="policy-name" name="name" required maxLength={100} />
            </Field>
            <Field label="Description" htmlFor="policy-description" error={err("description")}>
              <Input id="policy-description" name="description" maxLength={300} />
            </Field>
            <Field label="Effect" htmlFor="policy-effect" error={err("effect")}>
              <Select
                id="policy-effect"
                name="effect"
                defaultValue="allow"
                options={[
                  { value: "allow", label: "Allow" },
                  { value: "deny", label: "Deny" },
                ]}
              />
            </Field>
          </Grid>

          <Fieldset legend="Permissions" description="What this policy allows or denies.">
            <Stack gap="xs">
              <Checkbox id="policy-all" name="allActions" label="All permissions (*)" />
              <Grid cols={3}>
                {permissions.map((p) => (
                  <Checkbox key={p.slug} id={`policy-action-${p.slug}`} name="actions" value={p.slug} label={p.slug} />
                ))}
              </Grid>
              {err("actions") && <Alert tone="danger">{err("actions")}</Alert>}
            </Stack>
          </Fieldset>

          <Fieldset legend="Conditions" description="Leave a row's attribute empty to skip it. No conditions = applies to everyone in this organization.">
            <Stack gap="sm">
              {ROWS.map((i) => (
                <Grid cols={3} key={i}>
                  <Field label={`Condition ${i + 1}: attribute`} htmlFor={`cond${i}Field`}>
                    <Select
                      id={`cond${i}Field`}
                      name={`cond${i}Field`}
                      placeholder="—"
                      defaultValue=""
                      options={fields.map((f) => ({ value: f, label: f }))}
                    />
                  </Field>
                  <Field label={`Condition ${i + 1}: operator`} htmlFor={`cond${i}Op`}>
                    <Select
                      id={`cond${i}Op`}
                      name={`cond${i}Op`}
                      defaultValue="eq"
                      options={ops.map((o) => ({ value: o, label: OP_LABELS[o] ?? o }))}
                    />
                  </Field>
                  <Field label={`Condition ${i + 1}: value`} htmlFor={`cond${i}Value`}>
                    <Input id={`cond${i}Value`} name={`cond${i}Value`} maxLength={200} />
                  </Field>
                </Grid>
              ))}
              {err("conditions") && <Alert tone="danger">{err("conditions")}</Alert>}
              <Text size="sm" tone="muted">
                Attributes: roles (a list: use “includes”), department, clearanceLevel (1–5), env.hour (0–23, UTC), env.weekday (0 = Sunday).
              </Text>
            </Stack>
          </Fieldset>

          <div>
            <Button type="submit" disabled={pending}>
              {pending ? "Creating…" : "Create policy"}
            </Button>
          </div>
        </Stack>
      </form>
    </Card>
  );
}
