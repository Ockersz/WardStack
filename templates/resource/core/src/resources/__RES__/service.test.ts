import { beforeEach, describe, expect, it } from "vitest";
import { TENANCY } from "../../tenancy/scope";
import { ForbiddenError, NotFoundError, ValidationError } from "../../wardstack/errors";
import type { Actor, PermissionSlug } from "../../wardstack/permissions";
import { createMemoryResourceStore } from "../../wardstack/testing/memory-resource-store";
import { createTestWorld } from "../../wardstack/testing/memory-store";
import { %%ONE_CONST%%_AUDIT_FIELDS, type New%%ONE_PASCAL%%, type %%ONE_PASCAL%%Patch, type %%ONE_PASCAL%%Record } from "./definition";
import { create%%RES_PASCAL%%Service } from "./service";

/** The actor with exactly these permissions (the Role Matrix decides them in the app). */
const withPermissions = (actor: Actor, ...slugs: PermissionSlug[]): Actor => ({ ...actor, capabilities: new Set(slugs) });

const valid = {
%%VALID_INPUT%%
};

async function setup() {
  const w = createTestWorld();
  const records = createMemoryResourceStore<%%ONE_PASCAL%%Record, New%%ONE_PASCAL%%, %%ONE_PASCAL%%Patch>();
  const service = create%%RES_PASCAL%%Service(records, w.store, w.authz);
  const ownerId = await w.user("owner@t.dev", { "org-a": "ADMIN" });
  const memberId = await w.user("member@t.dev", { "org-a": "STAFF" });
  const owner = await w.actor(ownerId);
  const member = await w.actor(memberId);
  return { ...w, service, owner, member };
}

describe("%%LABEL_LOWER%% service", () => {
  let t: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    t = await setup();
  });

  it("every method needs its permission", async () => {
    const nobody = withPermissions(t.owner);
    const record = await t.service.create(t.owner, valid);
    await expect(t.service.list(nobody)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(t.service.get(nobody, record.id)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(t.service.create(nobody, valid)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(t.service.update(nobody, record.id, { %%UPDATE_INPUT%% })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(t.service.delete(nobody, record.id)).rejects.toBeInstanceOf(ForbiddenError);
    const viewer = withPermissions(t.owner, "%%RES%%:view"%%VIEW_ALL_ARG%%);
    await expect(t.service.create(viewer, valid)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(t.service.update(viewer, record.id, { %%UPDATE_INPUT%% })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(t.service.delete(viewer, record.id)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("creates, updates and deletes, and audits each change with allow-listed fields only", async () => {
    const editor = withPermissions(t.owner, "%%RES%%:view"%%VIEW_ALL_ARG%%, "%%RES%%:create", "%%RES%%:edit", "%%RES%%:delete");
    const record = await t.service.create(editor, valid);
    expect(await t.service.get(editor, record.id)).toMatchObject({ id: record.id, createdById: editor.userId });
    await t.service.update(editor, record.id, { %%UPDATE_INPUT%% });
    expect(await t.service.get(editor, record.id)).toMatchObject({ %%UPDATE_EXPECTED%% });
    await t.service.delete(editor, record.id);
    await expect(t.service.get(editor, record.id)).rejects.toBeInstanceOf(NotFoundError);

    const entries = (await t.store.audit.list(editor.scope)).filter((e) => e.resourceId === record.id);
    expect(entries.map((e) => e.action).sort()).toEqual(["%%ONE%%:create", "%%ONE%%:delete", "%%ONE%%:update"]);
    const allowed: readonly string[] = %%ONE_CONST%%_AUDIT_FIELDS;
    for (const e of entries) for (const key of Object.keys(e.changes ?? {})) expect(allowed).toContain(key);
  });

  it("rejects unknown fields and invalid values", async () => {
    await expect(t.service.create(t.owner, { ...valid, unknownField: 1 })).rejects.toBeInstanceOf(ValidationError);
    const record = await t.service.create(t.owner, valid);
    await expect(t.service.update(t.owner, record.id, { unknownField: 1 })).rejects.toBeInstanceOf(ValidationError);
    await expect(t.service.update(t.owner, record.id, {})).rejects.toBeInstanceOf(ValidationError);
  });

  it("a missing record is a 404", async () => {
    await expect(t.service.get(t.owner, "missing")).rejects.toBeInstanceOf(NotFoundError);
    await expect(t.service.delete(t.owner, "missing")).rejects.toBeInstanceOf(NotFoundError);
  });
// %%IF GUARDED%%

  it("a guarded field without its permission is rejected (403), not dropped", async () => {
    const editor = withPermissions(t.owner, "%%RES%%:view"%%VIEW_ALL_ARG%%, "%%RES%%:create", "%%RES%%:edit");
    await expect(t.service.create(editor, { ...valid, %%GUARDED_FIELD%%: %%GUARDED_VALUE%% })).rejects.toBeInstanceOf(ForbiddenError);
    const record = await t.service.create(editor, valid);
    await expect(t.service.update(editor, record.id, { %%GUARDED_FIELD%%: %%GUARDED_VALUE%% })).rejects.toBeInstanceOf(ForbiddenError);

    const trusted = withPermissions(editor, ...editor.capabilities, "%%GUARDED_SLUG%%");
    const updated = await t.service.update(trusted, record.id, { %%GUARDED_FIELD%%: %%GUARDED_VALUE%% });
    expect(updated.%%GUARDED_FIELD%%).toEqual(%%GUARDED_EXPECTED%%);
  });
// %%END%%
// %%IF ASSIGNEE%%

  it("without %%RES%%:view_all, people see only the records assigned to them (404 otherwise)", async () => {
    const mine = await t.service.create(t.owner, { ...valid, assigneeId: t.member.userId });
    const other = await t.service.create(t.owner, valid);
    const viewer = withPermissions(t.member, "%%RES%%:view");
    expect((await t.service.list(viewer)).map((r) => r.id)).toEqual([mine.id]);
    await expect(t.service.get(viewer, other.id)).rejects.toBeInstanceOf(NotFoundError);
    const all = withPermissions(t.member, "%%RES%%:view", "%%RES%%:view_all");
    expect((await t.service.list(all)).map((r) => r.id).sort()).toEqual([mine.id, other.id].sort());
  });

  it("only an active member of the organization can be assigned", async () => {
    await expect(t.service.create(t.owner, { ...valid, assigneeId: "nobody" })).rejects.toBeInstanceOf(ValidationError);
    await t.store.members.setActive(t.owner.scope, t.member.userId, false);
    await expect(t.service.create(t.owner, { ...valid, assigneeId: t.member.userId })).rejects.toBeInstanceOf(ValidationError);
  });
// %%END%%
// %%IF !ASSIGNEE%%

  it("everyone with %%RES%%:view sees every record", async () => {
    const record = await t.service.create(t.owner, valid);
    const viewer = withPermissions(t.member, "%%RES%%:view");
    expect((await t.service.list(viewer)).map((r) => r.id)).toEqual([record.id]);
    expect((await t.service.get(viewer, record.id)).id).toBe(record.id);
  });
// %%END%%

  it.runIf(TENANCY === "multi")("records of another organization are a 404", async () => {
    const record = await t.service.create(t.owner, valid);
    const outsiderId = await t.user("outsider@t.dev", { "org-b": "ADMIN" });
    const outsider = await t.actor(outsiderId, "org-b");
    await expect(t.service.get(outsider, record.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(t.service.update(outsider, record.id, { %%UPDATE_INPUT%% })).rejects.toBeInstanceOf(NotFoundError);
    await expect(t.service.delete(outsider, record.id)).rejects.toBeInstanceOf(NotFoundError);
    expect(await t.service.list(outsider)).toEqual([]);
  });
});
