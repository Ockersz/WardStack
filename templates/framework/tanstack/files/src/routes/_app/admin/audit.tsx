import { createFileRoute } from "@tanstack/react-router";
import { loadAuditPage } from "@/app/audit/audit.functions";
import { pageHead } from "@/app/head";
import { AppLink } from "@/app/navigation";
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
} from "@/wardstack/audit";
import { formatDateTime } from "@/wardstack/jobs";
import type { Tone } from "@/wardstack/ui-contract";

export const Route = createFileRoute("/_app/admin/audit")({
  validateSearch: (search: Record<string, unknown>): { action?: string; resourceType?: string } => ({
    action: typeof search.action === "string" && search.action ? search.action : undefined,
    resourceType: typeof search.resourceType === "string" && search.resourceType ? search.resourceType : undefined,
  }),
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => loadAuditPage({ data: deps }),
  head: pageHead("Audit log"),
  component: AuditLogPage,
});

function toneOf(action: string): Tone {
  if (action === "job:approve" || action.endsWith(":create")) return "success";
  if (action === "roles:update" || action.endsWith(":update")) return "warning";
  if (action.startsWith("auth:")) return "neutral";
  return "info";
}

const actionLabel = (action: string) => (isAuditAction(action) ? AUDIT_ACTION_LABELS[action] : action);

function AuditLogPage() {
  const { filter, entries } = Route.useLoaderData();
  const filtered = Boolean(filter.action || filter.resourceType);

  return (
    <Stack gap="lg">
      <PageHeader title="Audit log" description="Who did what in this organization, newest first. Entries cannot be edited or deleted." />
      {/* A plain GET form (works without JavaScript). Keyed by the filter: after "Clear" the selects remount with the new defaults. */}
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
          <LinkButton href="/admin/audit" variant="secondary" LinkComponent={AppLink}>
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
                  <Text size="sm">{e.summary || "—"}</Text>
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
