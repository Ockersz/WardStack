import { AuthLayout, LinkButton } from "@/ui";
import { brand } from "@/wardstack/theme";
import { AppLink } from "./navigation";

export function NotFoundPage() {
  return (
    <AuthLayout brand={brand} title="Page not found" description="It may have been moved, or you may not have access to it.">
      <LinkButton href="/jobs" LinkComponent={AppLink}>
        Back to jobs
      </LinkButton>
    </AuthLayout>
  );
}
