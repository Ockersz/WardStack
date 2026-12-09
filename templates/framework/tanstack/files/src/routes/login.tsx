import { createFileRoute } from "@tanstack/react-router";
import { loginFn, loadLoginPage, quickLoginFn } from "@/app/auth/auth.functions";
import { pageHead } from "@/app/head";
import { useFormAction } from "@/app/navigation";
import { Alert, AuthLayout, Button, Card, Field, Inline, Input, Stack, Text } from "@/ui";
import { brand } from "@/wardstack/theme";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { next?: string } => ({
    next: typeof search.next === "string" ? search.next : undefined,
  }),
  loader: () => loadLoginPage(),
  head: pageHead("Sign in"),
  component: LoginPage,
});

function LoginPage() {
  const { quickLogin } = Route.useLoaderData();
  const { next } = Route.useSearch();
  return (
    <AuthLayout
      brand={brand}
      title="Sign in"
      description="Use your work email and password."
      footer={quickLogin ? <QuickLogin {...quickLogin} /> : undefined}
    >
      <LoginForm next={next} />
    </AuthLayout>
  );
}

function LoginForm({ next }: { next?: string }) {
  const [state, formAction, pending] = useFormAction((formData) => loginFn({ data: formData }));
  return (
    <form action={formAction}>
      <Stack gap="md">
        {state.error && <Alert tone="danger">{state.error}</Alert>}
        <input type="hidden" name="next" value={next ?? ""} />
        <Field label="Email" htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" required defaultValue={state.values?.email} />
        </Field>
        <Field label="Password" htmlFor="password">
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? "Signing in…" : "Sign in"}
        </Button>
      </Stack>
    </form>
  );
}

/**
 * Development only: switch between demo roles in one click. The loader sends
 * the demo logins only when NODE_ENV is "development", and quickLoginFn refuses
 * every request outside development.
 */
function QuickLogin({ password, users }: { password: string; users: { email: string; label: string }[] }) {
  const [state, formAction, pending] = useFormAction((formData) => quickLoginFn({ data: formData }));
  return (
    <Card title="Quick login (development only)" description={`Demo password: ${password}`}>
      <Stack gap="sm">
        {state.error && <Alert tone="danger">{state.error}</Alert>}
        <Inline gap="sm">
          {users.map((u) => (
            <form key={u.email} action={formAction}>
              <input type="hidden" name="email" value={u.email} />
              <Button type="submit" variant="secondary" size="sm" disabled={pending}>
                {u.label}
              </Button>
            </form>
          ))}
        </Inline>
        <Text tone="muted">Shows each role&apos;s view of the app. Hidden in production.</Text>
      </Stack>
    </Card>
  );
}
