import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { findTemplatesRoot, incompatibility, KINDS, listCombos, loadAdapters, type Adapter, type Kind } from "../src/registry.js";
import { adapter, cleanup, fixtureTemplates } from "./helpers.js";

const empty = (): Record<Kind, Adapter[]> => ({ framework: [], ui: [], db: [], auth: [], tenancy: [adapter("tenancy", "single")] });

describe("incompatibility()", () => {
  it("returns null when nobody restricts anybody", () => {
    assert.equal(incompatibility([adapter("framework", "a"), adapter("db", "b")]), null);
  });
  it("returns null when the partner is in the allow-list", () => {
    const rbac = adapter("auth", "rbac", { compatibleWith: { db: ["postgres", "mysql"] } });
    assert.equal(incompatibility([rbac, adapter("db", "mysql")]), null);
  });
  it("explains a refused pairing, in either order", () => {
    const rbac = adapter("auth", "rbac", { compatibleWith: { db: ["postgres"] } });
    const mongo = adapter("db", "mongodb");
    for (const order of [[rbac, mongo], [mongo, rbac]]) {
      const reason = incompatibility(order);
      assert.match(reason ?? "", /auth "rbac" does not support db "mongodb".*postgres/);
    }
  });
  it("ignores restrictions on kinds that are not selected", () => {
    assert.equal(incompatibility([adapter("auth", "rbac", { compatibleWith: { framework: ["nextjs"] } })]), null);
  });
});

describe("listCombos()", () => {
  it("returns the cartesian product of stable adapters", () => {
    const all = empty();
    all.framework = [adapter("framework", "next"), adapter("framework", "tanstack")];
    all.ui = [adapter("ui", "tailwind"), adapter("ui", "mui")];
    all.db = [adapter("db", "postgres")];
    all.auth = [adapter("auth", "rbac")];
    assert.equal(listCombos(all).length, 4);
  });
  it("drops incompatible combinations", () => {
    const all = empty();
    all.framework = [adapter("framework", "next")];
    all.ui = [adapter("ui", "tailwind")];
    all.db = [adapter("db", "postgres"), adapter("db", "mongodb")];
    all.auth = [adapter("auth", "rbac", { compatibleWith: { db: ["postgres"] } })];
    assert.deepEqual(listCombos(all), [{ framework: "next", ui: "tailwind", db: "postgres", auth: "rbac", tenancy: "single" }]);
  });
  it("includes beta adapters only when asked", () => {
    const all = empty();
    all.framework = [adapter("framework", "next")];
    all.ui = [adapter("ui", "tailwind"), adapter("ui", "mui", {}, "beta")];
    all.db = [adapter("db", "postgres")];
    all.auth = [adapter("auth", "rbac")];
    assert.equal(listCombos(all).length, 1);
    assert.equal(listCombos(all, ["stable", "beta"]).length, 2);
  });
  it("multiplies by every tenancy mode", () => {
    const all = empty();
    all.framework = [adapter("framework", "next")];
    all.ui = [adapter("ui", "tailwind")];
    all.db = [adapter("db", "postgres")];
    all.auth = [adapter("auth", "rbac")];
    all.tenancy = [adapter("tenancy", "single"), adapter("tenancy", "multi", { compatibleWith: { db: ["mysql"] } })];
    assert.deepEqual(listCombos(all).map((c) => c.tenancy), ["single"]);
  });
  it("returns nothing if a kind has no adapters", () => {
    const all = empty();
    all.framework = [adapter("framework", "next")];
    assert.deepEqual(listCombos(all), []);
  });
});

describe("loadAdapters()", () => {
  const roots: string[] = [];
  after(() => cleanup(...roots));

  it("loads every kind from a template tree", () => {
    const root = fixtureTemplates();
    roots.push(root);
    const all = loadAdapters(root);
    for (const k of KINDS) assert.equal(all[k].length, 1, k);
  });
  it("rejects a manifest whose kind/id does not match its folder", () => {
    const root = fixtureTemplates({ "ui/kit/template.json": { kind: "ui", id: "other" } });
    roots.push(root);
    assert.throws(() => loadAdapters(root), /must have "kind": "ui" and "id": "kit"/);
  });
  it("sorts stable before beta, then by order, so the first one is the default", () => {
    const root = fixtureTemplates({
      "tenancy/a-beta/template.json": { kind: "tenancy", id: "a-beta", status: "beta", order: 0 },
      "tenancy/b-late/template.json": { kind: "tenancy", id: "b-late", status: "stable", order: 5 },
      "tenancy/c-early/template.json": { kind: "tenancy", id: "c-early", status: "stable", order: 1 },
    });
    roots.push(root);
    assert.deepEqual(loadAdapters(root).tenancy.map((a) => a.id), ["c-early", "b-late", "one", "a-beta"]);
  });
  it("finds the real templates and they form at least one stable combination", () => {
    const all = loadAdapters(findTemplatesRoot());
    assert.ok(listCombos(all).length >= 1);
  });
  it("offers single (default) and multi tenancy in the real templates", () => {
    const all = loadAdapters(findTemplatesRoot());
    assert.equal(all.tenancy[0]?.id, "single");
    assert.equal(all.tenancy[0]?.status, "stable");
    assert.ok(all.tenancy.some((a) => a.id === "multi"));
    const tenancies = new Set(listCombos(all, ["stable", "beta"]).map((c) => c.tenancy));
    assert.deepEqual([...tenancies].sort(), ["multi", "single"]);
  });
});
