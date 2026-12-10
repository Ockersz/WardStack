import { createFileRoute } from "@tanstack/react-router";
import { loadUsersPage } from "@/app/admin/users.functions";
import { pageHead } from "@/app/head";
import { AppLink } from "@/app/navigation";
import { Badge, Inline, LinkButton, PageHeader, Table, TBody, Td, Text, TextLink, Th, THead, Tr } from "@/ui";

export const Route = createFileRoute("/_app/admin/users/")({
  loader: () => loadUsersPage(),
  head: pageHead("Users"),
  component: UsersPage,
});

function UsersPage() {
  const { users, canManage } = Route.useLoaderData();
  return (
    <>
      <PageHeader
        title="Users"
        description="People who can sign in, and their roles."
        actions={
          canManage ? (
            <LinkButton href="/admin/users/new" LinkComponent={AppLink}>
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
                  <TextLink href={`/admin/users/${u.id}`} LinkComponent={AppLink}>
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
