import { createFileRoute } from "@tanstack/react-router";
import { loadPoliciesPage } from "@/app/admin/policies.functions";
import { PolicyForm } from "@/app/admin/policy-form";
import { PolicyRowActions } from "@/app/admin/policy-row-actions";
import { pageHead } from "@/app/head";
import { Badge, EmptyState, Inline, PageHeader, Stack, Table, TBody, Td, Text, Th, THead, Tr } from "@/ui";

export const Route = createFileRoute("/_app/admin/policies")({
  loader: () => loadPoliciesPage(),
  head: pageHead("Policies"),
  component: PoliciesPage,
});

function PoliciesPage() {
  const { policies, permissions, fields, ops } = Route.useLoaderData();

  return (
    <Stack gap="lg">
      <PageHeader
        title="Policies"
        description="Attribute-based access control. A permission is granted when an active Allow policy matches and no active Deny policy does. Changes apply on each user's next request."
      />
      {policies.length === 0 ? (
        <EmptyState title="No policies" description="Without an Allow policy nobody has any permission. Run npm run db:seed to restore the defaults." />
      ) : (
        <Table>
          <THead>
            <Tr>
              <Th>Policy</Th>
              <Th>Effect</Th>
              <Th>Permissions</Th>
              <Th>Conditions</Th>
              <Th>Status</Th>
              <Th align="right">Actions</Th>
            </Tr>
          </THead>
          <TBody>
            {policies.map((p) => (
              <Tr key={p.id}>
                <Td>
                  <Stack gap="xs">
                    <Text weight="medium">{p.name}</Text>
                    {p.description ? (
                      <Text size="sm" tone="muted">
                        {p.description}
                      </Text>
                    ) : null}
                  </Stack>
                </Td>
                <Td>
                  <Badge tone={p.effect === "deny" ? "danger" : "success"}>{p.effect === "deny" ? "Deny" : "Allow"}</Badge>
                </Td>
                <Td>
                  <Text size="sm" mono>
                    {p.actions === "*" ? "* (all)" : p.actions.join(", ")}
                  </Text>
                </Td>
                <Td>
                  <Text size="sm" mono>
                    {p.conditions}
                  </Text>
                </Td>
                <Td>
                  <Inline gap="xs" wrap>
                    <Badge tone={p.isActive ? "info" : "neutral"}>{p.isActive ? "Active" : "Inactive"}</Badge>
                    {p.locked ? <Badge tone="warning">Locked</Badge> : null}
                  </Inline>
                </Td>
                <Td align="right">
                  {p.locked ? (
                    <Text size="sm" tone="muted">
                      Cannot be changed
                    </Text>
                  ) : (
                    <PolicyRowActions policy={p} />
                  )}
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
      <PolicyForm permissions={permissions} fields={fields} ops={ops} />
    </Stack>
  );
}
