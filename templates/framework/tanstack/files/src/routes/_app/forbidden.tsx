import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/app/head";
import { AppLink } from "@/app/navigation";
import { EmptyState, LinkButton } from "@/ui";

export const Route = createFileRoute("/_app/forbidden")({
  head: pageHead("No access"),
  component: ForbiddenPage,
});

function ForbiddenPage() {
  return (
    <EmptyState
      title="You don't have access to that page"
      description="Ask an administrator if you need this permission."
      action={
        <LinkButton href="/jobs" variant="secondary" LinkComponent={AppLink}>
          Back to jobs
        </LinkButton>
      }
    />
  );
}
