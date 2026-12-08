import { notFound } from "next/navigation";
import { ABAC_DEPARTMENTS, authz, CLEARANCE_LEVELS, subjectAttributes } from "@/server/authz";
import { requirePermission } from "@/server/guard";
import { usersService } from "@/server/services";
import { PageHeader } from "@/ui";
import { NotFoundError } from "@/wardstack/errors";
import { UserForm } from "../user-form";

export default async function EditUserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requirePermission("users:manage");
  const user = await usersService.get(actor, id).catch((e: unknown) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });
  const [roles, attributes] = await Promise.all([authz.listRoles(), subjectAttributes.get(actor, id)]);
  return (
    <>
      <PageHeader title={user.name} description={user.email} />
      <UserForm user={user} roles={roles} attributes={{ ...attributes, departments: ABAC_DEPARTMENTS, clearanceLevels: CLEARANCE_LEVELS }} isSelf={user.id === actor.userId} />
    </>
  );
}
