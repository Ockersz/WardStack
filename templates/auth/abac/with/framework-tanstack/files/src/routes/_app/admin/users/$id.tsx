import { createFileRoute } from "@tanstack/react-router";
import { UserForm } from "@/app/admin/user-form";
import { loadUserPage } from "@/app/admin/users.functions";
import { PageHeader } from "@/ui";
import { brand } from "@/wardstack/theme";

export const Route = createFileRoute("/_app/admin/users/$id")({
  loader: ({ params }) => loadUserPage({ data: params.id }),
  head: ({ loaderData }) => ({ meta: [{ title: `${loaderData?.user.name ?? "User"} · ${brand.name}` }] }),
  component: EditUserPage,
});

function EditUserPage() {
  const { user, roles, attributes, isSelf } = Route.useLoaderData();
  return (
    <>
      <PageHeader title={user.name} description={user.email} />
      <UserForm key={user.id} user={user} roles={roles} attributes={attributes} isSelf={isSelf} />
    </>
  );
}
