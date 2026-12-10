import { authz } from "@/server/authz";
import { requirePermission } from "@/server/guard";
import { PageHeader } from "@/ui";
import { UserForm } from "../user-form";

export const metadata = { title: "New user" };

export default async function NewUserPage() {
  await requirePermission("users:manage");
  const roles = await authz.listRoles();
  return (
    <>
      <PageHeader title="New user" description="They can sign in right away with this password." />
      <UserForm roles={roles} />
    </>
  );
}
