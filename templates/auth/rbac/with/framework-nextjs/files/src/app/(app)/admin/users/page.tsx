import Link from "next/link";
import { requirePermission } from "@/server/guard";
import { usersService } from "@/server/services";
import { Badge, Inline, LinkButton, PageHeader, Table, TBody, Td, Text, TextLink, Th, THead, Tr } from "@/ui";
import { can } from "@/wardstack/permissions";

export const metadata = { title: "Users" };

export default async function UsersPage() {
  const actor = await requirePermission("users:view");
  const users = await usersService.list(actor);
  const canManage = can(actor, "users:manage");

  return (
    <>
      <PageHeader
        title="Users"
        description="People who can sign in, and their roles."
        actions={
          canManage ? (
            <LinkButton href="/admin/users/new" LinkComponent={Link}>
              New user
            </LinkButton>
          ) : undefined
        }
      />
      <Table>
        <THead>
          <Tr>
            <Th>Name</Th>
            <Th>Email</Th>
            <Th>Roles</Th>
            <Th>Status</Th>
          </Tr>
        </THead>
        <TBody>
          {users.map((u) => (
            <Tr key={u.id}>
              <Td>
                {canManage ? (
                  <TextLink href={`/admin/users/${u.id}`} LinkComponent={Link}>
                    {u.name}
                  </TextLink>
                ) : (
                  <Text weight="medium">{u.name}</Text>
                )}
              </Td>
              <Td>{u.email}</Td>
              <Td>
                <Inline gap="xs">
                  {u.roles.length ? u.roles.map((r) => <Badge key={r}>{r}</Badge>) : <Text tone="muted">No roles</Text>}
                </Inline>
              </Td>
              <Td>{u.isActive ? <Badge tone="success">Active</Badge> : <Badge tone="danger">Deactivated</Badge>}</Td>
            </Tr>
          ))}
        </TBody>
      </Table>
    </>
  );
}
