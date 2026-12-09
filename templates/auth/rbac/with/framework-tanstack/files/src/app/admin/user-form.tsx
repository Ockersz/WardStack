import { useFormAction } from "@/app/navigation";
import { Alert, Button, Card, Checkbox, Field, Fieldset, Grid, Input, Stack } from "@/ui";
import type { RoleSummary } from "@/wardstack/contracts";
import { newUserDefaultRoles } from "@/wardstack/permissions";
import type { UserDetail } from "@/wardstack/services/users";
import { createUserFn, updateUserFn } from "./users.functions";

export function UserForm({ user, roles, isSelf }: { user?: UserDetail; roles: RoleSummary[]; isSelf?: boolean }) {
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

        <div>
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : isNew ? "Create user" : "Save user"}
          </Button>
        </div>
      </Stack>
    </form>
  );
}
