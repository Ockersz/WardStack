"use client";

import { useActionState } from "react";
import type { FormState } from "@/server/form-state";
import { Alert, Button, Card, Field, Fieldset, Grid, Input, Select, Stack, Textarea } from "@/ui";
import type { JobRecord } from "@/wardstack/contracts";
import { dateTimeInputValue, priceInputValue } from "@/wardstack/jobs";
import { useCan } from "@/wardstack/react/auth-provider";
import { createJobAction, updateJobAction } from "./actions";

/**
 * One form for every role. Fields the user may not change are disabled here
 * (UX), and the server rejects them if they are submitted anyway (security).
 */
export function JobForm({ job, people }: { job?: JobRecord; people: { id: string; name: string }[] }) {
  const isNew = !job;
  const canEditDetails = useCan(isNew ? "jobs:create" : "jobs:edit");
  const canEditPrice = useCan("jobs:edit_pricing");
  const locked = job?.status === "APPROVED";

  const action = isNew ? createJobAction : updateJobAction.bind(null, job.id);
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, {});
  const v = (key: string, fallback: string) => state.values?.[key] ?? fallback;
  const err = (key: string) => state.fieldErrors?.[key];

  const canSubmit = !locked && (canEditDetails || canEditPrice);

  return (
    <form action={formAction}>
      <Stack gap="lg">
        {state.error && <Alert tone="danger">{state.error}</Alert>}
        {state.success && <Alert tone="success">{state.success}</Alert>}
        {locked && <Alert tone="info">This job is approved and locked.</Alert>}

        <Card title="Job details">
          <Fieldset
            disabled={!canEditDetails || locked}
            description={!canEditDetails ? "Read-only: you don't have permission to edit job details." : undefined}
          >
            <Grid cols={2}>
              <Field label="Title" htmlFor="title" error={err("title")}>
                <Input id="title" name="title" required defaultValue={v("title", job?.title ?? "")} />
              </Field>
              <Field label="Customer" htmlFor="customerName" error={err("customerName")}>
                <Input id="customerName" name="customerName" required defaultValue={v("customerName", job?.customerName ?? "")} />
              </Field>
              <Field label="Address" htmlFor="address" error={err("address")}>
                <Input id="address" name="address" required defaultValue={v("address", job?.address ?? "")} />
              </Field>
              <Field label="Scheduled for" htmlFor="scheduledFor" error={err("scheduledFor")}>
                <Input
                  id="scheduledFor"
                  name="scheduledFor"
                  type="datetime-local"
                  defaultValue={v("scheduledFor", dateTimeInputValue(job?.scheduledFor ?? null))}
                />
              </Field>
              <Field label="Assignee" htmlFor="assigneeId" error={err("assigneeId")}>
                <Select
                  id="assigneeId"
                  name="assigneeId"
                  placeholder="Unassigned"
                  options={people.map((p) => ({ value: p.id, label: p.name }))}
                  defaultValue={v("assigneeId", job?.assigneeId ?? "")}
                />
              </Field>
            </Grid>
            <Field label="Notes" htmlFor="notes" error={err("notes")}>
              <Textarea id="notes" name="notes" defaultValue={v("notes", job?.notes ?? "")} />
            </Field>
          </Fieldset>
        </Card>

        <Card title="Pricing">
          <Fieldset
            disabled={!canEditPrice || locked}
            description={!canEditPrice ? "Only users with the jobs:edit_pricing permission can set the price." : undefined}
          >
            <Field label="Price (USD)" htmlFor="price" error={err("priceCents")} hint="Leave empty if not priced yet.">
              <Input
                id="price"
                name="price"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                defaultValue={v("price", priceInputValue(job?.priceCents ?? null))}
              />
            </Field>
          </Fieldset>
        </Card>

        {canSubmit && (
          <div>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : isNew ? "Create job" : "Save changes"}
            </Button>
          </div>
        )}
      </Stack>
    </form>
  );
}
