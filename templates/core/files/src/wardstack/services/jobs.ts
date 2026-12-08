import type { DataStore, JobRecord } from "../contracts";
import { ConflictError, NotFoundError, ValidationError } from "../errors";
import { jobFieldPermissions, parseCreateJob, parseUpdateJob } from "../jobs";
import { diffChanges } from "../audit";
import { assertCan, assertFieldPermissions, can, type Actor } from "../permissions";
import { auditBy } from "./audit";

/** The only job fields the audit log may contain (allow-list). */
const JOB_AUDIT_FIELDS = [
  "title",
  "customerName",
  "address",
  "scheduledFor",
  "priceCents",
  "assigneeId",
  "notes",
  "status",
] as const satisfies readonly (keyof JobRecord)[];

/**
 * The security boundary for jobs. Every method checks permissions before it
 * touches data, and every store call carries `actor.scope`, so jobs of another
 * organization are invisible (404), never forbidden (403).
 */
export function createJobsService(store: DataStore) {
  /** The assignee must be an active member of the SAME scope. */
  async function assertAssignable(actor: Actor, assigneeId: string | null | undefined) {
    if (!assigneeId) return;
    const member = await store.members.get(actor.scope, assigneeId);
    if (!member || !member.isActive) throw new ValidationError({ assigneeId: "Choose an active user" });
  }

  async function audit(actor: Actor, action: "job:create" | "job:update" | "job:complete" | "job:approve", before: JobRecord | null, after: JobRecord) {
    await store.audit.record(
      actor.scope,
      auditBy(actor, { action, resourceType: "job", resourceId: after.id, changes: diffChanges(before, after, JOB_AUDIT_FIELDS) }),
    );
  }

  const service = {
    /** Users without jobs:view_all only see jobs assigned to them. */
    async list(actor: Actor): Promise<JobRecord[]> {
      assertCan(actor, "jobs:view");
      return can(actor, "jobs:view_all")
        ? store.jobs.list(actor.scope)
        : store.jobs.list(actor.scope, { assigneeId: actor.userId });
    },

    /** Not-visible and not-found look the same, so job ids cannot be probed. */
    async get(actor: Actor, id: string): Promise<JobRecord> {
      assertCan(actor, "jobs:view");
      const job = await store.jobs.findById(actor.scope, id);
      if (!job) throw new NotFoundError("Job not found.");
      if (!can(actor, "jobs:view_all") && job.assigneeId !== actor.userId) throw new NotFoundError("Job not found.");
      return job;
    },

    async create(actor: Actor, raw: unknown): Promise<JobRecord> {
      assertCan(actor, "jobs:create");
      const input = parseCreateJob(raw);
      assertFieldPermissions(actor, input, jobFieldPermissions, "jobs:create");
      await assertAssignable(actor, input.assigneeId);
      const job = await store.jobs.create(actor.scope, {
        title: input.title,
        customerName: input.customerName,
        address: input.address,
        scheduledFor: input.scheduledFor ?? null,
        priceCents: input.priceCents ?? null,
        assigneeId: input.assigneeId ?? null,
        notes: input.notes ?? null,
        createdById: actor.userId,
      });
      await audit(actor, "job:create", null, job);
      return job;
    },

    /** Each field needs jobs:edit, except price, which needs jobs:edit_pricing. */
    async update(actor: Actor, id: string, raw: unknown): Promise<JobRecord> {
      const job = await service.get(actor, id);
      const input = parseUpdateJob(raw);
      if (Object.values(input).every((v) => v === undefined)) {
        throw new ValidationError({ _form: "Nothing to update." });
      }
      assertFieldPermissions(actor, input, jobFieldPermissions, "jobs:edit");
      if (job.status === "APPROVED") throw new ConflictError("Approved jobs are locked.");
      await assertAssignable(actor, input.assigneeId);
      const updated = await store.jobs.update(actor.scope, id, input);
      if (!updated) throw new NotFoundError("Job not found.");
      await audit(actor, "job:update", job, updated);
      return updated;
    },

    async complete(actor: Actor, id: string): Promise<JobRecord> {
      assertCan(actor, "jobs:complete");
      const job = await service.get(actor, id);
      if (job.status !== "SCHEDULED") throw new ConflictError("Only scheduled jobs can be completed.");
      const updated = await store.jobs.update(actor.scope, id, { status: "COMPLETED", completedAt: new Date() });
      if (!updated) throw new NotFoundError("Job not found.");
      await audit(actor, "job:complete", job, updated);
      return updated;
    },

    async approve(actor: Actor, id: string): Promise<JobRecord> {
      assertCan(actor, "jobs:approve");
      const job = await service.get(actor, id);
      if (job.status !== "COMPLETED") throw new ConflictError("Only completed jobs can be approved.");
      const updated = await store.jobs.update(actor.scope, id, { status: "APPROVED", approvedAt: new Date() });
      if (!updated) throw new NotFoundError("Job not found.");
      await audit(actor, "job:approve", job, updated);
      return updated;
    },

    /** Active members a job can be assigned to (for the assignee dropdown). */
    async assignableUsers(actor: Actor) {
      assertCan(actor, "jobs:view");
      const users = await store.members.list(actor.scope);
      return users.filter((u) => u.isActive).map((u) => ({ id: u.id, name: u.name }));
    },
  };

  return service;
}

export type JobsService = ReturnType<typeof createJobsService>;
