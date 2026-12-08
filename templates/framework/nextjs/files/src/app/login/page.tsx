import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getActor } from "@/server/guard";
import { AuthLayout, Button, Card, Inline, Stack, Text } from "@/ui";
import { DEMO_PASSWORD, DEMO_USERS } from "@/wardstack/demo";
import { brand } from "@/wardstack/theme";
import { quickLoginAction } from "./actions";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await getActor()) redirect("/jobs");
  const { next } = await searchParams;
  const isDev = process.env.NODE_ENV === "development";

  return (
    <AuthLayout
      brand={brand}
      title="Sign in"
      description="Use your work email and password."
      footer={isDev ? <QuickLogin /> : undefined}
    >
      <LoginForm next={next} />
    </AuthLayout>
  );
}

/** Development only: switch between demo roles in one click (password: demo1234). */
function QuickLogin() {
  return (
    <Card title="Quick login (development only)" description={`Demo password: ${DEMO_PASSWORD}`}>
      <Stack gap="sm">
        <Inline gap="sm">
          {DEMO_USERS.map((u) => (
            <form key={u.email} action={quickLoginAction}>
              <input type="hidden" name="email" value={u.email} />
              <Button type="submit" variant="secondary" size="sm">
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
