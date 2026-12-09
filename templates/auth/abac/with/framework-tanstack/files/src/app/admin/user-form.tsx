import { useFormAction } from "@/app/navigation";
import type { SubjectAttributes } from "@/server/authz/evaluator";
import { Alert, Button, Card, Checkbox, Field, Fieldset, Grid, Input, Select, Stack } from "@/ui";
import type { RoleSummary } from "@/wardstack/contracts";
import { newUserDefaultRoles } from "@/wardstack/permissions";
import type { UserDetail } from "@/wardstack/services/users";
import { createUserFn, updateUserFn } from "./users.functions";

export function UserForm({
  user,
  roles,
  attributes,
  isSelf,
}: {
  user?: UserDetail;
  roles: RoleSummary[];
  /** ABAC attributes in the active organization, and the choices offered (existing users only). */
  attributes?: SubjectAttributes & { departments: readonly string[]; clearanceLevels: readonly number[] };
  isSelf?: boolean;
}) {
  const isNew = !user;
  const [state, formAction, pending] = useFormAction((formData) =>
    isNew ? createUserFn({ data: formData }) : updateUserFn({ data: formData }),
  );
  const err = (k: string) => state.fieldErrors?.[k];
  // Someone who also belongs to another organization manages their own name and password.
  const identityLocked = !isNew && !user.identityEditable;

  return (
    <form action={formAction}>
      {user && <input type="hidden" name="$userId" value={user.id} />}
      <Stack gap="lg">
        {state.error && <Alert tone="danger">{state.error}</Alert>}
        {state.success && <Alert tone="success">{state.success}</Alert>}

        <Card title="Profile">
          <Fieldset
            disabled={identityLocked}
            description={identityLocked ? "This person also belongs to another organization. Only they can change their name or password." : undefined}
          >
            <Grid cols={2}>
              <Field label="Name" htmlFor="name" error={err("name")}>
                <Input id="name" name="name" required defaultValue={state.values?.name ?? user?.name ?? ""} />
              </Field>
              <Field label="Email" htmlFor="email" error={err("email")} hint={isNew ? undefined : "Email cannot be changed."}>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  required
                  disabled={!isNew}
                  defaultValue={state.values?.email ?? user?.email ?? ""}
                />
              </Field>
              <Field
                label={isNew ? "Password" : "New password"}
                htmlFor="password"
                error={err("password")}
                hint={isNew ? "At least 8 characters." : "Leave empty to keep the current password."}
              >
                <Input id="password" name="password" type="password" autoComplete="new-password" required={isNew} minLength={8} />
              </Field>
            </Grid>
          </Fieldset>
        </Card>

        <Card title="Access" description="Roles decide which permissions this user has.">
          <Fieldset disabled={isSelf} description={isSelf ? "You cannot change your own roles or deactivate yourself." : undefined}>
            <input type="hidden" name="accessFields" value="1" />
            {/* Keyed by the saved access: after a save the checkboxes start again from the
                server's data (UI kits with stateful checkboxes ignore a changed defaultChecked). */}
            <Stack gap="sm" key={user ? `${user.roles.join(",")}|${user.isActive}` : "new"}>
              {roles.map((r) => (
                <Checkbox
                  key={r.name}
                  id={`role-${r.name}`}
                  name="roles"
                  value={r.name}
                  defaultChecked={user ? user.roles.includes(r.name) : (newUserDefaultRoles as readonly string[]).includes(r.name)}
                  label={`${r.name}${r.description ? ` — ${r.description}` : ""}`}
                />
              ))}
              {err("roles") && <Alert tone="danger">{err("roles")}</Alert>}
              {!isNew && <Checkbox id="isActive" name="isActive" defaultChecked={user.isActive} label="Active (can sign in)" />}
            </Stack>
          </Fieldset>
        </Card>

        {!isNew && attributes && (
          <Card title="Attributes" description="Policies grant permissions from these attributes (see Policies). They apply in this organization only.">
            <Fieldset disabled={isSelf} description={isSelf ? "You cannot change your own attributes." : undefined}>
              <input type="hidden" name="attributeFields" value="1" />
              <Grid cols={2}>
                <Field label="Department" htmlFor="department" error={err("department")}>
                  <Select
                    id="department"
                    name="department"
                    placeholder="None"
                    defaultValue={state.values?.department ?? attributes.department}
                    options={[...new Set([...attributes.departments, attributes.department].filter(Boolean))].map((d) => ({ value: d, label: d }))}
                  />
                </Field>
                <Field label="Clearance level" htmlFor="clearanceLevel" error={err("clearanceLevel")} hint="1 (lowest) to 5 (highest).">
                  <Select
                    id="clearanceLevel"
                    name="clearanceLevel"
                    defaultValue={state.values?.clearanceLevel ?? String(attributes.clearanceLevel)}
                    options={attributes.clearanceLevels.map((n) => ({ value: String(n), label: String(n) }))}
                  />
                </Field>
              </Grid>
            </Fieldset>
          </Card>
        )}

        <div>
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : isNew ? "Create user" : "Save user"}
          </Button>
        </div>
      </Stack>
    </form>
  );
}
