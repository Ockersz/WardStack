import { createFileRoute } from "@tanstack/react-router";
import { RoleMatrix } from "@/app/admin/role-matrix";
import { loadRolesPage } from "@/app/admin/roles.functions";
import { pageHead } from "@/app/head";
import { PageHeader } from "@/ui";

export const Route = createFileRoute("/_app/admin/roles")({
  loader: () => loadRolesPage(),
  head: pageHead("Roles & permissions"),
  component: RolesPage,
});

function RolesPage() {
  const matrix = Route.useLoaderData();
  return (
    <>
      <PageHeader
        title="Roles & permissions"
        description="Tick what each role may do. Changes apply immediately, no redeploy. Add new permissions in permissions.config.ts."
      />
      <RoleMatrix roles={matrix.roles} permissions={matrix.permissions} grants={matrix.grants} />
    </>
  );
}
