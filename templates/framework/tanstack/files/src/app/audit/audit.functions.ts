import { createServerFn } from "@tanstack/react-start";
import { requirePermission } from "@/server/guard";
import { pageData } from "@/server/page";
import { auditService } from "@/server/services";
import { isAuditAction, isAuditResourceType, summarizeChanges } from "@/wardstack/audit";

/** The audit log page. Invalid filter values are dropped here (GET /api/audit answers 400 for them instead). */
export const loadAuditPage = createServerFn({ method: "GET" })
  .validator((search: { action?: string; resourceType?: string }) => ({
    action: typeof search?.action === "string" ? search.action : undefined,
    resourceType: typeof search?.resourceType === "string" ? search.resourceType : undefined,
  }))
  .handler(({ data }) =>
    pageData(async () => {
      const actor = await requirePermission("audit:view");
      const filter = {
        action: isAuditAction(data.action) ? data.action : undefined,
        resourceType: isAuditResourceType(data.resourceType) ? data.resourceType : undefined,
      };
      const entries = await auditService.list(actor, filter);
      // `changes` is summarized here: the page shows only the summary, and raw JSON never reaches the browser.
      return {
        filter,
        entries: entries.map(({ changes, ...entry }) => ({ ...entry, summary: summarizeChanges(changes) })),
      };
    }),
  );
