import Link from "next/link";
import { AuthLayout, LinkButton } from "@/ui";
import { brand } from "@/wardstack/theme";

export default function NotFound() {
  return (
    <AuthLayout brand={brand} title="Page not found" description="It may have been moved, or you may not have access to it.">
      <LinkButton href="/jobs" LinkComponent={Link}>
        Back to jobs
      </LinkButton>
    </AuthLayout>
  );
}
