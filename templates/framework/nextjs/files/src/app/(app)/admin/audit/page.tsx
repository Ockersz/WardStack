import Link from "next/link";
import { requirePermission } from "@/server/guard";
import { auditService } from "@/server/services";
import {
  Badge,
  Button,
  EmptyState,
  Field,
  Inline,
  LinkButton,
  PageHeader,
  Select,
  Stack,
  Table,
  TBody,
  Td,
  Text,
  Th,
  THead,
  Tr,
} from "@/ui";
import {
  AUDIT_ACTION_LABELS,
  AUDIT_ACTIONS,
  AUDIT_RESOURCE_LABELS,
  AUDIT_RESOURCE_TYPES,
  isAuditAction,
  isAuditResourceType,
  summarizeChanges,
} from "@/wardstack/audit";
import { formatDateTime } from "@/wardstack/jobs";
import type { Tone } from "@/wardstack/ui-contract";

export const metadata = { title: "Audit log" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

function toneOf(action: string): Tone {
  if (action === "job:approve" || action.endsWith(":create")) return "success";
  if (action === "roles:update" || action.endsWith(":update")) return "warning";
  if (action.startsWith("auth:")) return "neutral";
  return "info";
}

const actionLabel = (action: string) => (isAuditAction(action) ? AUDIT_ACTION_LABELS[action] : action);

export default async function AuditLogPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requirePermission("audit:view");
  const params = await searchParams;
  // Invalid values are dropped here (the API answers 400 for them instead).
  const action = first(params.action);
  const resourceType = first(params.resourceType);
  const filter = {
    action: isAuditAction(action) ? action : undefined,
    resourceType: isAuditResourceType(resourceType) ? resourceType : undefined,
  };
  const entries = await auditService.list(actor, filter);
  const filtered = Boolean(filter.action || filter.resourceType);

  return (
    <Stack gap="lg">
      <PageHeader title="Audit log" description="Who did what in this organization, newest first. Entries cannot be edited or deleted." />
      {/* Keyed by the filter: after a client-side navigation (e.g. "Clear") the selects remount with the new defaults. */}
      <form key={`${filter.action ?? ""}|${filter.resourceType ?? ""}`} method="get" action="/admin/audit">
        <Inline gap="md" align="end" wrap>
          <Field label="Action" htmlFor="audit-action">
            <Select
              id="audit-action"
              name="action"
              placeholder="All actions"
              defaultValue={filter.action ?? ""}
              options={AUDIT_ACTIONS.map((a) => ({ value: a, label: AUDIT_ACTION_LABELS[a] }))}
            />
          </Field>
          <Field label="Resource" htmlFor="audit-resource">
            <Select
              id="audit-resource"
              name="resourceType"
              placeholder="All resources"
              defaultValue={filter.resourceType ?? ""}
              options={AUDIT_RESOURCE_TYPES.map((r) => ({ value: r, label: AUDIT_RESOURCE_LABELS[r] }))}
            />
          </Field>
          <Button type="submit">Filter</Button>
          <LinkButton href="/admin/audit" variant="secondary" LinkComponent={Link}>
            Clear
          </LinkButton>
        </Inline>
      </form>
      {entries.length === 0 ? (
        <EmptyState
          title={filtered ? "No matching entries" : "No activity yet"}
          description={filtered ? "Try a different action or resource." : "Sign-ins and changes will appear here."}
        />
      ) : (
        <Table>
          <THead>
            <Tr>
              <Th>Time</Th>
              <Th>Actor</Th>
              <Th>Action</Th>
              <Th>Resource</Th>
              <Th>Changes</Th>
              <Th>IP</Th>
            </Tr>
          </THead>
          <TBody>
            {entries.map((e) => (
              <Tr key={e.id}>
                <Td>{formatDateTime(e.createdAt)}</Td>
                <Td>{e.actorEmail}</Td>
                <Td>
                  <Badge tone={toneOf(e.action)}>{actionLabel(e.action)}</Badge>
                </Td>
                <Td>
                  <Stack gap="xs">
                    <Text size="sm">{isAuditResourceType(e.resourceType) ? AUDIT_RESOURCE_LABELS[e.resourceType] : e.resourceType}</Text>
                    {e.resourceId ? (
                      <Text size="sm" tone="muted" mono>
                        {e.resourceId}
                      </Text>
                    ) : null}
                  </Stack>
                </Td>
                <Td>
                  <Text size="sm">{summarizeChanges(e.changes) || "—"}</Text>
                </Td>
                <Td>
                  <Text size="sm" tone="muted" mono>
                    {e.ipAddress ?? "—"}
                  </Text>
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
    </Stack>
  );
}
