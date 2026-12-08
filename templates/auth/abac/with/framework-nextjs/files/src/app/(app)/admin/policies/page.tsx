import { CONDITION_FIELDS, CONDITION_OPS, describeConditions, policyService } from "@/server/authz";
import { requirePermission } from "@/server/guard";
import { Badge, Button, EmptyState, Inline, PageHeader, Stack, Table, TBody, Td, Text, Th, THead, Tr } from "@/ui";
import { deletePolicyAction, setPolicyActiveAction } from "./actions";
import { PolicyForm } from "./policy-form";

export const metadata = { title: "Policies" };

export default async function PoliciesPage() {
  const actor = await requirePermission("roles:manage");
  const { policies, permissions } = await policyService.list(actor);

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
                    {describeConditions(p.conditions)}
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
                    <Inline gap="xs" align="end">
                      <form action={setPolicyActiveAction}>
                        <input type="hidden" name="id" value={p.id} />
                        <input type="hidden" name="isActive" value={p.isActive ? "false" : "true"} />
                        <Button type="submit" variant="secondary" size="sm" aria-label={`${p.isActive ? "Deactivate" : "Activate"} ${p.name}`}>
                          {p.isActive ? "Deactivate" : "Activate"}
                        </Button>
                      </form>
                      <form action={deletePolicyAction}>
                        <input type="hidden" name="id" value={p.id} />
                        <Button type="submit" variant="danger" size="sm" aria-label={`Delete ${p.name}`}>
                          Delete
                        </Button>
                      </form>
                    </Inline>
                  )}
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
      <PolicyForm permissions={permissions} fields={[...CONDITION_FIELDS]} ops={[...CONDITION_OPS]} />
    </Stack>
  );
}
