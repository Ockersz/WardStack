import { createFileRoute } from "@tanstack/react-router";
import { UserForm } from "@/app/admin/user-form";
import { loadNewUserPage } from "@/app/admin/users.functions";
import { pageHead } from "@/app/head";
import { PageHeader } from "@/ui";

export const Route = createFileRoute("/_app/admin/users/new")({
  loader: () => loadNewUserPage(),
  head: pageHead("New user"),
  component: NewUserPage,
});

function NewUserPage() {
  const { roles } = Route.useLoaderData();
  return (
    <>
      <PageHeader title="New user" description="They can sign in right away with this password." />
      <UserForm roles={roles} />
    </>
  );
}
