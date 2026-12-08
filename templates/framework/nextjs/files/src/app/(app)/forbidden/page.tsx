import Link from "next/link";
import { EmptyState, LinkButton } from "@/ui";

export const metadata = { title: "No access" };

export default function ForbiddenPage() {
  return (
    <EmptyState
      title="You don't have access to that page"
      description="Ask an administrator if you need this permission."
      action={
        <LinkButton href="/jobs" variant="secondary" LinkComponent={Link}>
          Back to jobs
        </LinkButton>
      }
    />
  );
}
