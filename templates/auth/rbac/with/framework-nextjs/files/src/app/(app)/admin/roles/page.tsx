import { roleMatrix } from "@/server/authz";
import { requirePermission } from "@/server/guard";
import { PageHeader } from "@/ui";
import { RoleMatrix } from "./role-matrix";

export const metadata = { title: "Roles & permissions" };

export default async function RolesPage() {
  const actor = await requirePermission("roles:manage");
  const matrix = await roleMatrix.get(actor);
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
