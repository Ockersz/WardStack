import { describe, expect, it } from "vitest";
import type { ResourceRef, VisibilityActor } from "./contracts";
import type { PermissionSlug } from "./permissions";
import { recordTypeRule, recordTypes, type RecordTypeRule } from "./record-types";
import { assigneeVisibility, createAssigneeVisibility } from "./visibility";

const scope = {} as never;
const actor = (userId: string, ...capabilities: PermissionSlug[]): VisibilityActor => ({ userId, capabilities: new Set(capabilities) });
// A ref of any type, including ones the registry does not know (cast: tests only).
const ref = (type: string, id: string, assigneeId: string | null) => ({ type, id, assigneeId, createdById: "u0" }) as unknown as ResourceRef;

describe("record types", () => {
  it("registers jobs with their assignee rule", () => {
    expect(recordTypeRule("job")).toEqual({ type: "job", assignee: true, viewAll: "jobs:view_all" });
    expect(recordTypeRule("nope")).toBeUndefined();
  });

  it("has one rule per type", () => {
    const types = recordTypes.map((r) => r.type);
    expect(new Set(types).size).toBe(types.length);
  });
});

describe("assignee visibility", () => {
  it("jobs: view_all sees every job, everyone else only their own", async () => {
    expect(await assigneeVisibility.canView(scope, actor("u1"), ref("job", "j1", "u1"))).toBe(true);
    expect(await assigneeVisibility.canView(scope, actor("u1"), ref("job", "j2", "u2"))).toBe(false);
    expect(await assigneeVisibility.canView(scope, actor("u1"), ref("job", "j3", null))).toBe(false);
    expect(await assigneeVisibility.canView(scope, actor("u1", "jobs:view_all"), ref("job", "j2", "u2"))).toBe(true);
    expect(await assigneeVisibility.visibilityFilter(scope, actor("u1"), "job")).toEqual({ assigneeIds: ["u1"] });
    expect(await assigneeVisibility.visibilityFilter(scope, actor("u1", "jobs:view_all"), "job")).toEqual({ all: true });
  });

  // Rules as `create-wardstack add` registers them: one with an assignee, one without.
  const rules: RecordTypeRule[] = [
    { type: "invoice", assignee: true, viewAll: "jobs:view_all" },
    { type: "note", assignee: false },
  ];
  const visibility = createAssigneeVisibility((type) => rules.find((r) => r.type === type));

  it("applies each type's own rule", async () => {
    expect(await visibility.canView(scope, actor("u1"), ref("invoice", "i1", "u1"))).toBe(true);
    expect(await visibility.canView(scope, actor("u1"), ref("invoice", "i2", "u2"))).toBe(false);
    expect(await visibility.visibilityFilter(scope, actor("u1"), "invoice" as never)).toEqual({ assigneeIds: ["u1"] });
  });

  it("without an assignee, every record in the scope is visible", async () => {
    expect(await visibility.canView(scope, actor("u1"), ref("note", "n1", null))).toBe(true);
    expect(await visibility.visibilityFilter(scope, actor("u1"), "note" as never)).toEqual({ all: true });
  });

  it("fails closed on an unknown type", async () => {
    expect(await visibility.canView(scope, actor("u1", "jobs:view_all"), ref("job", "j1", "u1"))).toBe(false);
    expect(await visibility.visibilityFilter(scope, actor("u1", "jobs:view_all"), "job")).toEqual({});
  });
});
