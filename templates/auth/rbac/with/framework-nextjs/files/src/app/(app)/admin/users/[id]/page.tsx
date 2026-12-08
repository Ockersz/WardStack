import { notFound } from "next/navigation";
import { authz } from "@/server/authz";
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
  const roles = await authz.listRoles();
  return (
    <>
      <PageHeader title={user.name} description={user.email} />
      <UserForm user={user} roles={roles} isSelf={user.id === actor.userId} />
    </>
  );
}
