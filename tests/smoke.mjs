// End-to-end smoke test against a running generated app (seeded with demo data).
// Usage: node tests/smoke.mjs http://localhost:3100 [--expect-color #0f766e] [--dev] [--tenancy single|multi] [--auth rbac|abac|rebac] [--resources invoices,notes]
//
// Checks the security boundary through the JSON API (same services as the UI),
// role-specific rendering of pages, cookie flags and theming.

const base = process.argv[2] ?? "http://localhost:3000";
const colorArg = process.argv.indexOf("--expect-color");
const expectColor = colorArg > 0 ? process.argv[colorArg + 1] : null;
const devMode = process.argv.includes("--dev");
const tenancyArg = process.argv.indexOf("--tenancy");
const tenancy = tenancyArg > 0 ? process.argv[tenancyArg + 1] : "single";
const authArg = process.argv.indexOf("--auth");
const auth = authArg > 0 ? process.argv[authArg + 1] : "rbac";
// Resources added with `create-wardstack add resource` (the harness's --with-resource): their slugs join ADMIN's.
const resourcesArg = process.argv.indexOf("--resources");
const resources = resourcesArg > 0 ? process.argv[resourcesArg + 1].split(",").filter(Boolean) : [];
const CORE_SLUGS = ["jobs:view", "jobs:view_all", "jobs:create", "jobs:edit", "jobs:edit_pricing", "jobs:complete", "jobs:approve", "users:view", "users:manage", "roles:manage", "audit:view"];
/** ADMIN ("*") holds every core slug and every slug of the added resources, and nothing else. */
const hasEveryPermission = (caps = []) =>
  CORE_SLUGS.every((s) => caps.includes(s)) &&
  resources.every((r) => caps.includes(`${r}:view`) && caps.includes(`${r}:delete`)) &&
  caps.every((s) => CORE_SLUGS.includes(s) || resources.some((r) => s.startsWith(`${r}:`)));
const everyPermissionLabel = `${CORE_SLUGS.length} core permissions${resources.length ? ` + ${resources.join(", ")}` : ""}`;
/** The auth model's admin page for roles:manage: the Role Matrix (RBAC), the Policy Manager (ABAC) or Teams (ReBAC). */
const ACCESS_PAGE = { abac: "/admin/policies", rebac: "/admin/teams" }[auth] ?? "/admin/roles";
const PASSWORD = "demo1234";
// Must match sessionCookieName() in src/wardstack/session.ts.
const COOKIE = devMode ? "ws_session" : "__Host-ws_session";

let failures = 0;
let passes = 0;
function check(name, ok, detail = "") {
  if (ok) {
    passes++;
    console.log(`  ok   ${name}`);
  } else {
    failures++;
    console.log(`  FAIL ${name}${detail ? `  -> ${detail}` : ""}`);
  }
}

async function request(path, { cookie, method = "GET", json, redirect = "manual" } = {}) {
  const headers = {};
  if (cookie) headers.cookie = cookie;
  if (json !== undefined) headers["content-type"] = "application/json";
  const res = await fetch(base + path, { method, headers, body: json === undefined ? undefined : JSON.stringify(json), redirect });
  const text = await res.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { status: res.status, headers: res.headers, body, text };
}

async function login(email, password = PASSWORD) {
  const res = await request("/api/auth/login", { method: "POST", json: { email, password } });
  const setCookie = (res.headers.getSetCookie?.() ?? [res.headers.get("set-cookie") ?? ""]).find((c) => c.startsWith(`${COOKIE}=`)) ?? "";
  const cookie = setCookie.split(";")[0];
  return { res, cookie, setCookie };
}

function sessionCookieFrom(res) {
  const setCookie = (res.headers.getSetCookie?.() ?? [res.headers.get("set-cookie") ?? ""]).find((c) => c.startsWith(`${COOKIE}=`)) ?? "";
  return setCookie.split(";")[0];
}

const sameSet = (a, b) => JSON.stringify([...(a ?? [])].sort()) === JSON.stringify([...(b ?? [])].sort());

/** Sample input for the resources the harness adds (scripts/test-combos.mjs RESOURCES). */
const RESOURCE_SAMPLES = {
  invoices: { one: "invoice", create: { title: "Smoke invoice", amount: 12500, paid: false, status: "draft" }, update: { status: "sent", paid: true } },
  notes: { one: "note", create: { subject: "Smoke note" }, update: { body: "Updated by smoke" } },
};

/** CRUD, permissions, validation and audit for one generated resource, through its JSON API. */
async function resourceChecks(name, { admin, staff }) {
  const sample = RESOURCE_SAMPLES[name];
  if (!sample) throw new Error(`smoke: no sample input for resource "${name}"`);
  console.log(`  -- resource: ${name} --`);
  check(`anonymous GET /api/${name} -> 401`, (await request(`/api/${name}`)).status === 401);
  const staffList = await request(`/api/${name}`, { cookie: staff.cookie });
  check(`STAFF GET /api/${name} -> 403 (no ${name}:view by default)`, staffList.status === 403, String(staffList.status));
  const staffCreate = await request(`/api/${name}`, { method: "POST", cookie: staff.cookie, json: sample.create });
  check(`STAFF POST /api/${name} -> 403`, staffCreate.status === 403, String(staffCreate.status));
  const unknown = await request(`/api/${name}`, { method: "POST", cookie: admin.cookie, json: { ...sample.create, notAField: 1 } });
  check(`unknown field -> 400`, unknown.status === 400, String(unknown.status));

  const created = await request(`/api/${name}`, { method: "POST", cookie: admin.cookie, json: sample.create });
  const record = created.body?.[sample.one];
  check(`ADMIN POST /api/${name} -> 201`, created.status === 201 && typeof record?.id === "string", `${created.status} ${created.text.slice(0, 200)}`);
  if (!record?.id) return;
  const list = await request(`/api/${name}`, { cookie: admin.cookie });
  check(`ADMIN GET /api/${name} lists it`, list.status === 200 && (list.body?.[name] ?? []).some((r) => r.id === record.id), String(list.status));
  const patched = await request(`/api/${name}/${record.id}`, { method: "PATCH", cookie: admin.cookie, json: sample.update });
  check(`ADMIN PATCH /api/${name}/:id -> 200`, patched.status === 200 && Object.entries(sample.update).every(([k, v]) => patched.body?.[sample.one]?.[k] === v), `${patched.status} ${patched.text.slice(0, 200)}`);
  const page = await request(`/${name}/${record.id}`, { cookie: admin.cookie });
  check(`ADMIN /${name}/:id page renders`, page.status === 200 && page.text.includes(Object.values(sample.create)[0]), String(page.status));
  const staffGet = await request(`/api/${name}/${record.id}`, { cookie: staff.cookie });
  check(`STAFF GET /api/${name}/:id -> 403`, staffGet.status === 403, String(staffGet.status));
  const deleted = await request(`/api/${name}/${record.id}`, { method: "DELETE", cookie: admin.cookie });
  check(`ADMIN DELETE /api/${name}/:id -> 204`, deleted.status === 204, String(deleted.status));
  const gone = await request(`/api/${name}/${record.id}`, { cookie: admin.cookie });
  check(`deleted ${sample.one} -> 404`, gone.status === 404, String(gone.status));
  const malformed = await request(`/api/${name}/not-a-uuid`, { cookie: admin.cookie });
  check(`malformed id -> 404`, malformed.status === 404, String(malformed.status));
  const audit = (await request(`/api/audit?resourceType=${sample.one}&limit=200`, { cookie: admin.cookie })).body?.entries ?? [];
  const actions = audit.filter((e) => e.resourceId === record.id).map((e) => e.action);
  check(`${sample.one} create/update/delete are audited`, ["create", "update", "delete"].every((a) => actions.includes(`${sample.one}:${a}`)), JSON.stringify(actions));
}

/** Multi-tenant demo: North Branch (admin = ADMIN) and South Branch (admin = STAFF, supervisor = MANAGER). */
async function multiTenantChecks({ admin, supervisor, staff }) {
  console.log("  -- multi-tenant --");
  const me = await request("/api/auth/me", { cookie: admin.cookie });
  check("admin starts in North Branch", me.body?.organization?.name === "North Branch", JSON.stringify(me.body?.organization));
  const orgs = me.body?.organizations ?? [];
  check("admin belongs to North and South", sameSet(orgs.map((o) => o.name), ["North Branch", "South Branch"]), JSON.stringify(orgs));
  const north = orgs.find((o) => o.name === "North Branch");
  const south = orgs.find((o) => o.name === "South Branch");
  const meStaff = await request("/api/auth/me", { cookie: staff.cookie });
  check("staff belongs only to North", meStaff.body?.organizations?.length === 1 && meStaff.body.organization?.id === north?.id);

  const northJobs = (await request("/api/jobs", { cookie: admin.cookie })).body?.jobs ?? [];
  check("North jobs contain no South jobs", northJobs.length >= 4 && northJobs.every((j) => !j.title.startsWith("South:")));

  // Switch admin to South: new cookie, STAFF capabilities, only South jobs.
  const sw = await request("/api/auth/organization", { method: "POST", cookie: admin.cookie, json: { organizationId: south?.id } });
  const adminSouth = sessionCookieFrom(sw);
  check("switch to a member organization -> 200", sw.status === 200 && sw.body?.organization?.id === south?.id, `${sw.status} ${JSON.stringify(sw.body)}`);
  check("switch issues a new session cookie", !!adminSouth && adminSouth !== admin.cookie);
  const meSouth = await request("/api/auth/me", { cookie: adminSouth });
  check("admin is STAFF in South (jobs:view + jobs:complete)", sameSet(meSouth.body?.capabilities, ["jobs:complete", "jobs:view"]) && sameSet(meSouth.body?.roles, ["STAFF"]), JSON.stringify(meSouth.body));
  const adminSouthJobs = (await request("/api/jobs", { cookie: adminSouth })).body?.jobs ?? [];
  check("admin in South sees only their South job", adminSouthJobs.length === 1 && adminSouthJobs[0].title.startsWith("South:"), JSON.stringify(adminSouthJobs.map((j) => j.title)));
  const southAdminPage = await request(ACCESS_PAGE, { cookie: adminSouth });
  check(`admin in South loses ${ACCESS_PAGE}`, [302, 307, 308].includes(southAdminPage.status) || southAdminPage.text.includes("/forbidden"), String(southAdminPage.status));

  // Supervisor is MANAGER in both: any 404 below is caused by tenancy, not by role.
  const swSup = await request("/api/auth/organization", { method: "POST", cookie: supervisor.cookie, json: { organizationId: south?.id } });
  const supSouth = sessionCookieFrom(swSup);
  const supSouthJobs = (await request("/api/jobs", { cookie: supSouth })).body?.jobs ?? [];
  check("MANAGER in South sees exactly the 2 South jobs", supSouthJobs.length === 2 && supSouthJobs.every((j) => j.title.startsWith("South:")), JSON.stringify(supSouthJobs.map((j) => j.title)));
  const northJob = northJobs.find((j) => j.status === "SCHEDULED") ?? northJobs[0];
  // ADMIN in North holds EVERY permission, so a 404 on a South job can only come from tenancy.
  const southJob = supSouthJobs.find((j) => j.status === "SCHEDULED") ?? supSouthJobs[0];
  const crossGet = await request(`/api/jobs/${southJob.id}`, { cookie: admin.cookie });
  const crossPatch = await request(`/api/jobs/${southJob.id}`, { method: "PATCH", cookie: admin.cookie, json: { title: "cross-tenant" } });
  const crossComplete = await request(`/api/jobs/${southJob.id}/complete`, { method: "POST", cookie: admin.cookie });
  const crossApprove = await request(`/api/jobs/${southJob.id}/approve`, { method: "POST", cookie: admin.cookie });
  check("cross-tenant GET/PATCH/complete/approve as ADMIN -> 404", [crossGet, crossPatch, crossComplete, crossApprove].every((r) => r.status === 404), [crossGet, crossPatch, crossComplete, crossApprove].map((r) => r.status).join(","));
  const supCross = await request(`/api/jobs/${northJob.id}`, { cookie: supSouth });
  check("MANAGER in South cannot read a North job (404)", supCross.status === 404, String(supCross.status));
  const southAfter = (await request(`/api/jobs/${southJob.id}`, { cookie: supSouth })).body?.job;
  check("South job unchanged by cross-tenant writes", southAfter && southAfter.title !== "cross-tenant" && southAfter.status === southJob.status);
  const supSouthUsers = await request("/admin/users", { cookie: supSouth });
  check("South users page lists only South members", supSouthUsers.status === 200 && supSouthUsers.text.includes("supervisor@demo.com") && !supSouthUsers.text.includes("staff@demo.com"));

  // Switching to an organization you do not belong to.
  const notMember = await request("/api/auth/organization", { method: "POST", cookie: staff.cookie, json: { organizationId: south?.id } });
  check("switch to a non-member organization -> 403", notMember.status === 403 && !sessionCookieFrom(notMember), String(notMember.status));
  const garbage = await request("/api/auth/organization", { method: "POST", cookie: admin.cookie, json: { organizationId: "not-a-uuid" } });
  check("switch to a malformed organization id -> 403", garbage.status === 403, String(garbage.status));
  const missing = await request("/api/auth/organization", { method: "POST", cookie: admin.cookie, json: {} });
  check("switch without organizationId -> 400", missing.status === 400, String(missing.status));
  const anonSwitch = await request("/api/auth/organization", { method: "POST", json: { organizationId: south?.id } });
  check("anonymous switch -> 401", anonSwitch.status === 401 || [302, 307, 308].includes(anonSwitch.status), String(anonSwitch.status));

  // Back to North: full ADMIN again.
  const back = await request("/api/auth/organization", { method: "POST", cookie: adminSouth, json: { organizationId: north?.id } });
  const meBack = await request("/api/auth/me", { cookie: sessionCookieFrom(back) });
  check(`switching back to North restores ADMIN (${everyPermissionLabel})`, hasEveryPermission(meBack.body?.capabilities), JSON.stringify(meBack.body?.capabilities));

  // Audit log isolation. ADMIN in North holds every permission, so anything missing below is tenancy.
  const northSwitches = (await request("/api/audit?action=auth:org_switch&limit=200", { cookie: admin.cookie })).body?.entries ?? [];
  check("org switch back into North is audited in North", northSwitches.some((e) => e.changes?.toOrganizationId === north?.id && e.actorEmail === "admin@demo.com"), JSON.stringify(northSwitches.slice(0, 3)));
  check("North's audit log never shows switches into South", northSwitches.every((e) => e.changes?.toOrganizationId !== south?.id), JSON.stringify(northSwitches.filter((e) => e.changes?.toOrganizationId === south?.id).slice(0, 2)));
  const northJobEntries = (await request("/api/audit?resourceType=job&limit=200", { cookie: admin.cookie })).body?.entries ?? [];
  const southJobIds = new Set(supSouthJobs.map((j) => j.id));
  check("North's audit log never shows South jobs", northJobEntries.length > 0 && northJobEntries.every((e) => !southJobIds.has(e.resourceId)));
  const southAudit = await Promise.all([adminSouth, supSouth].map((cookie) => request("/api/audit", { cookie })));
  check("South members without audit:view cannot read South's log (403)", southAudit.every((r) => r.status === 403), southAudit.map((r) => r.status).join(","));

  const adminPage = await request("/jobs", { cookie: admin.cookie });
  check("sidebar shows the organization switcher", adminPage.text.includes('id="ws-organization"') && adminPage.text.includes("South Branch"));
  const staffPage = await request("/jobs", { cookie: staff.cookie });
  check("single-membership users see the organization name, no switcher", staffPage.text.includes("North Branch") && !staffPage.text.includes('id="ws-organization"'));
}

async function singleTenantChecks({ admin }) {
  console.log("  -- single organization --");
  const me = await request("/api/auth/me", { cookie: admin.cookie });
  check("no organization in /api/auth/me", me.body?.organization === null && me.body?.organizations?.length === 0, JSON.stringify(me.body));
  const sw = await request("/api/auth/organization", { method: "POST", cookie: admin.cookie, json: { organizationId: "x" } });
  check("no organization switch endpoint (404)", sw.status === 404, String(sw.status));
  const page = await request("/jobs", { cookie: admin.cookie });
  check("no organization switcher in the sidebar", page.status === 200 && !page.text.includes('id="ws-organization"'));
}

async function main() {
  console.log(`Smoke testing ${base} (${tenancy} tenancy)`);

  // --- Anonymous ---
  const anonJobs = await request("/jobs");
  check("anonymous /jobs redirects to /login", [302, 307, 308].includes(anonJobs.status) && (anonJobs.headers.get("location") ?? "").includes("/login"), `${anonJobs.status} ${anonJobs.headers.get("location")}`);
  const anonApi = await request("/api/jobs");
  check("anonymous GET /api/jobs -> 401", anonApi.status === 401, String(anonApi.status));
  const loginPage = await request("/login");
  check("login page renders", loginPage.status === 200 && loginPage.text.includes("Sign in"), String(loginPage.status));
  if (expectColor) check(`theme color ${expectColor} injected as --ws-primary`, loginPage.text.includes(`--ws-primary:${expectColor}`));

  // Color mode: the ws_theme cookie becomes <html data-theme>, allow-listed.
  const htmlTag = (text) => /<html[^>]*>/.exec(text)?.[0] ?? "";
  check("color mode: no cookie, no data-theme (CSS follows the config)", !htmlTag(loginPage.text).includes("data-theme"), htmlTag(loginPage.text));
  check("color mode: dark and system rules are in the page", loginPage.text.includes(':root[data-theme="dark"]{color-scheme:dark'));
  const darkLogin = await request("/login", { cookie: "ws_theme=dark" });
  check("color mode: ws_theme=dark -> <html data-theme=\"dark\">", htmlTag(darkLogin.text).includes('data-theme="dark"'), htmlTag(darkLogin.text));
  const lightLogin = await request("/login", { cookie: "ws_theme=light" });
  check("color mode: ws_theme=light -> <html data-theme=\"light\">", htmlTag(lightLogin.text).includes('data-theme="light"'), htmlTag(lightLogin.text));
  const tampered = await request("/login", { cookie: 'ws_theme="><script>alert(1)</script>' });
  check("color mode: a tampered cookie is ignored", tampered.status === 200 && !htmlTag(tampered.text).includes("data-theme") && !tampered.text.includes("<script>alert(1)"), htmlTag(tampered.text));
  check(devMode ? "quick login shown in development" : "quick login hidden in production", loginPage.text.includes("Quick login") === devMode);
  check("security headers set", loginPage.headers.get("x-frame-options") === "DENY" && loginPage.headers.get("x-content-type-options") === "nosniff");

  // --- Login ---
  const bad = await login("admin@demo.com", "wrong-password");
  check("wrong password -> 401", bad.res.status === 401, String(bad.res.status));
  const unknown = await login("nobody@demo.com");
  check("unknown email -> same 401 message", unknown.res.status === 401 && unknown.res.body?.error === bad.res.body?.error);
  const nonJson = await fetch(base + "/api/auth/login", { method: "POST", body: "email=a", headers: { "content-type": "application/x-www-form-urlencoded" } });
  check("non-JSON login body -> 415", nonJson.status === 415, String(nonJson.status));

  const admin = await login("admin@demo.com");
  const supervisor = await login("supervisor@demo.com");
  const staff = await login("staff@demo.com");
  const staff2 = await login("staff2@demo.com");
  check("all demo users can log in", [admin, supervisor, staff, staff2].every((u) => u.res.status === 200));
  check(`session cookie is named ${COOKIE}`, admin.setCookie.startsWith(`${COOKIE}=`), admin.setCookie);
  check("session cookie is HttpOnly", /httponly/i.test(admin.setCookie), admin.setCookie);
  check("session cookie has Path=/", /;\s*path=\/(;|$)/i.test(admin.setCookie), admin.setCookie);
  check("session cookie has no Domain", !/;\s*domain=/i.test(admin.setCookie), admin.setCookie);
  check("session cookie is SameSite=Strict", /samesite=strict/i.test(admin.setCookie), admin.setCookie);
  if (!devMode) check("session cookie is Secure in production", /;\s*secure/i.test(admin.setCookie), admin.setCookie);

  // --- Capabilities (/api/auth/me) ---
  const meAdmin = await request("/api/auth/me", { cookie: admin.cookie });
  const meSup = await request("/api/auth/me", { cookie: supervisor.cookie });
  const meStaff = await request("/api/auth/me", { cookie: staff.cookie });
  check(`ADMIN has every permission (${everyPermissionLabel})`, hasEveryPermission(meAdmin.body?.capabilities), JSON.stringify(meAdmin.body?.capabilities));
  check("only ADMIN holds audit:view by default", meAdmin.body?.capabilities?.includes("audit:view") && !meSup.body?.capabilities?.includes("audit:view"));
  check("MANAGER can edit pricing and approve", ["jobs:edit_pricing", "jobs:approve"].every((c) => meSup.body?.capabilities?.includes(c)));
  check("MANAGER cannot manage roles", !meSup.body?.capabilities?.includes("roles:manage"));
  check("STAFF has exactly jobs:view + jobs:complete", JSON.stringify([...(meStaff.body?.capabilities ?? [])].sort()) === JSON.stringify(["jobs:complete", "jobs:view"]), JSON.stringify(meStaff.body?.capabilities));
  const staffId = meStaff.body?.user?.id;

  // --- Job visibility ---
  const supJobs = await request("/api/jobs", { cookie: supervisor.cookie });
  const staffJobs = await request("/api/jobs", { cookie: staff.cookie });
  check("supervisor sees all 4 demo jobs", supJobs.body?.jobs?.length >= 4, String(supJobs.body?.jobs?.length));
  check("staff sees only jobs assigned to them", staffJobs.body?.jobs?.length > 0 && staffJobs.body.jobs.every((j) => j.assigneeId === staffId));
  const otherJob = supJobs.body.jobs.find((j) => j.assigneeId && j.assigneeId !== staffId);
  const otherGet = await request(`/api/jobs/${otherJob.id}`, { cookie: staff.cookie });
  check("staff GET of someone else's job -> 404", otherGet.status === 404, String(otherGet.status));
  // Relationships: in the demo, staff2 leads the team "Field crew" and staff is a member (ReBAC only).
  const staff2Id = (await request("/api/auth/me", { cookie: staff2.cookie })).body?.user?.id;
  const staff2Jobs = (await request("/api/jobs", { cookie: staff2.cookie })).body?.jobs ?? [];
  const staffsJob = staffJobs.body.jobs[0];
  if (auth === "rebac") {
    check(
      "team lead (staff2) sees the member's jobs and their own, nobody else's",
      staffJobs.body.jobs.every((j) => staff2Jobs.some((k) => k.id === j.id)) && staff2Jobs.every((j) => j.assigneeId === staffId || j.assigneeId === staff2Id),
      `${staff2Jobs.length} jobs`,
    );
    check("team lead GET of a member's job -> 200", (await request(`/api/jobs/${staffsJob.id}`, { cookie: staff2.cookie })).status === 200);
    const leadEdit = await request(`/api/jobs/${staffsJob.id}`, { method: "PATCH", cookie: staff2.cookie, json: { title: "lead edit" } });
    check("seeing a job grants no action: team lead PATCH -> 403", leadEdit.status === 403, String(leadEdit.status));
    const leadsJob = staff2Jobs.find((j) => j.assigneeId === staff2Id);
    check("a member does not see the lead's job (404)", !!leadsJob && (await request(`/api/jobs/${leadsJob.id}`, { cookie: staff.cookie })).status === 404);
  } else {
    check("staff2 sees only jobs assigned to them", staff2Jobs.every((j) => j.assigneeId === staff2Id));
    check("staff2 GET of staff's job -> 404", (await request(`/api/jobs/${staffsJob.id}`, { cookie: staff2.cookie })).status === 404);
  }
  const junk = await request("/api/jobs/not-a-uuid", { cookie: admin.cookie });
  check("malformed job id -> 404 (not 500)", junk.status === 404, String(junk.status));

  // --- Field-level and action permissions (staff) ---
  const scheduled = staffJobs.body.jobs.find((j) => j.status === "SCHEDULED");
  const priceAttempt = await request(`/api/jobs/${scheduled.id}`, { method: "PATCH", cookie: staff.cookie, json: { priceCents: 1 } });
  check("staff PATCH price -> 403 (field-level)", priceAttempt.status === 403 && priceAttempt.body?.permission === "jobs:edit_pricing", JSON.stringify(priceAttempt.body));
  const titleAttempt = await request(`/api/jobs/${scheduled.id}`, { method: "PATCH", cookie: staff.cookie, json: { title: "hacked" } });
  check("staff PATCH title -> 403", titleAttempt.status === 403, String(titleAttempt.status));
  const statusAttempt = await request(`/api/jobs/${scheduled.id}`, { method: "PATCH", cookie: supervisor.cookie, json: { status: "APPROVED" } });
  check("PATCH of status field is rejected (400)", statusAttempt.status === 400, String(statusAttempt.status));
  const createAttempt = await request("/api/jobs", { method: "POST", cookie: staff.cookie, json: { title: "x", customerName: "y", address: "z" } });
  check("staff POST job -> 403", createAttempt.status === 403, String(createAttempt.status));

  // --- Workflow ---
  const completed = await request(`/api/jobs/${scheduled.id}/complete`, { method: "POST", cookie: staff.cookie });
  check("staff completes own scheduled job", completed.status === 200 && completed.body?.job?.status === "COMPLETED", JSON.stringify(completed.body));
  const staffApprove = await request(`/api/jobs/${scheduled.id}/approve`, { method: "POST", cookie: staff.cookie });
  check("staff approve -> 403", staffApprove.status === 403, String(staffApprove.status));
  const approved = await request(`/api/jobs/${scheduled.id}/approve`, { method: "POST", cookie: supervisor.cookie });
  check("supervisor approves completed job", approved.status === 200 && approved.body?.job?.status === "APPROVED", JSON.stringify(approved.body));
  const lockedEdit = await request(`/api/jobs/${scheduled.id}`, { method: "PATCH", cookie: admin.cookie, json: { title: "late change" } });
  check("approved job is locked (409)", lockedEdit.status === 409, String(lockedEdit.status));
  const approveAgain = await request(`/api/jobs/${scheduled.id}/approve`, { method: "POST", cookie: supervisor.cookie });
  check("approving twice -> 409", approveAgain.status === 409, String(approveAgain.status));

  // --- Supervisor creates a priced job ---
  const created = await request("/api/jobs", {
    method: "POST",
    cookie: supervisor.cookie,
    json: { title: "Smoke test job", customerName: "Smoke Co", address: "1 Test St", priceCents: 9900, assigneeId: staffId },
  });
  check("supervisor creates priced job (201)", created.status === 201 && created.body?.job?.priceCents === 9900, JSON.stringify(created.body));
  const invalid = await request("/api/jobs", { method: "POST", cookie: supervisor.cookie, json: { title: "", customerName: "x", address: "y" } });
  check("invalid input -> 400 with fieldErrors", invalid.status === 400 && invalid.body?.fieldErrors?.title, JSON.stringify(invalid.body));

  // --- Pages per role ---
  const staffList = await request("/jobs", { cookie: staff.cookie });
  const supList = await request("/jobs", { cookie: supervisor.cookie });
  check("jobs page renders for staff", staffList.status === 200 && staffList.text.includes("Jobs assigned to you"));
  check("'New job' hidden for staff", !staffList.text.includes("New job"));
  check("'New job' shown for supervisor", supList.text.includes("New job"));
  check("staff sidebar has no admin links", !staffList.text.includes("/admin/users"));
  const staffDetail = await request(`/jobs/${created.body.job.id}`, { cookie: staff.cookie });
  check("staff job page: fieldsets disabled", staffDetail.status === 200 && (staffDetail.text.match(/<fieldset[^>]*\sdisabled=""/g) ?? []).length === 2);
  check("staff job page: no save button", !staffDetail.text.includes("Save changes"));
  check("staff job page: 'Mark as completed' shown", staffDetail.text.includes("Mark as completed"));
  const supDetail = await request(`/jobs/${created.body.job.id}`, { cookie: supervisor.cookie });
  check("supervisor job page: fields editable", supDetail.status === 200 && !/<fieldset[^>]*\sdisabled=""/.test(supDetail.text) && supDetail.text.includes("Save changes"));

  const supRoles = await request(ACCESS_PAGE, { cookie: supervisor.cookie });
  check(`supervisor ${ACCESS_PAGE} -> /forbidden`, [302, 307, 308].includes(supRoles.status) ? (supRoles.headers.get("location") ?? "").includes("/forbidden") : supRoles.text.includes("/forbidden"), `${supRoles.status} ${supRoles.headers.get("location")}`);
  const supUsers = await request("/admin/users", { cookie: supervisor.cookie });
  check("supervisor can view users (users:view)", supUsers.status === 200 && supUsers.text.includes("staff@demo.com"));
  check("supervisor has no 'New user' button", !supUsers.text.includes("New user"));
  const adminRoles = await request(ACCESS_PAGE, { cookie: admin.cookie });
  if (auth === "abac") {
    check("admin policy manager renders the default policies", adminRoles.status === 200 && ["Role: ADMIN", "Role: MANAGER", "Role: STAFF", "Finance can price jobs"].every((t) => adminRoles.text.includes(t)));
    check("the super-role policy is locked", adminRoles.text.includes("Locked") && !adminRoles.text.includes("Delete Role: ADMIN"));
    const otherModel = await request("/admin/roles", { cookie: admin.cookie });
    check("ABAC has no role matrix (404)", otherModel.status === 404, String(otherModel.status));
  } else if (auth === "rebac") {
    check("admin teams page lists the demo team and its lead", adminRoles.status === 200 && adminRoles.text.includes("Field crew") && adminRoles.text.includes("Theo Tech"));
    const [roles, policies] = await Promise.all([request("/admin/roles", { cookie: admin.cookie }), request("/admin/policies", { cookie: admin.cookie })]);
    check("admin role matrix renders (ReBAC grants)", roles.status === 200 && roles.text.includes("jobs:edit_pricing") && roles.text.includes("ADMIN (all)"));
    check("ReBAC has no policy manager (404)", policies.status === 404, String(policies.status));
    const supMatrix = await request("/admin/roles", { cookie: supervisor.cookie });
    check("supervisor /admin/roles -> /forbidden", [302, 307, 308].includes(supMatrix.status) ? (supMatrix.headers.get("location") ?? "").includes("/forbidden") : supMatrix.text.includes("/forbidden"), String(supMatrix.status));
  } else {
    check("admin role matrix renders", adminRoles.status === 200 && adminRoles.text.includes("jobs:edit_pricing") && adminRoles.text.includes("ADMIN (all)"));
  }
  const adminUsers = await request("/admin/users", { cookie: admin.cookie });
  check("admin users page has 'New user'", adminUsers.text.includes("New user"));

  // --- Audit log ---
  const supAudit = await request("/api/audit", { cookie: supervisor.cookie });
  const staffAudit = await request("/api/audit", { cookie: staff.cookie });
  check("MANAGER/STAFF GET /api/audit -> 403", supAudit.status === 403 && staffAudit.status === 403, `${supAudit.status}/${staffAudit.status}`);
  check("anonymous GET /api/audit -> 401", (await request("/api/audit")).status === 401);
  const auditAll = await request("/api/audit?limit=200", { cookie: admin.cookie });
  const entries = auditAll.body?.entries ?? [];
  const has = (action, resourceId) => entries.some((e) => e.action === action && (resourceId === undefined || e.resourceId === resourceId));
  check("ADMIN GET /api/audit -> 200 with entries", auditAll.status === 200 && entries.length > 0, String(auditAll.status));
  check("login is audited (with actor email)", entries.some((e) => e.action === "auth:login" && e.actorEmail === "admin@demo.com"));
  check("job create/complete/approve are audited", has("job:create", created.body.job.id) && has("job:complete", scheduled.id) && has("job:approve", scheduled.id));
  check("failed logins are not audited", !entries.some((e) => e.actorEmail === "nobody@demo.com"));
  const approveEntry = entries.find((e) => e.action === "job:approve" && e.resourceId === scheduled.id);
  check("audit diff records the status change", approveEntry?.changes?.status?.before === "COMPLETED" && approveEntry?.changes?.status?.after === "APPROVED", JSON.stringify(approveEntry?.changes));
  const byAction = (await request("/api/audit?action=job:create", { cookie: admin.cookie })).body?.entries ?? [];
  check("?action= filters", byAction.length > 0 && byAction.every((e) => e.action === "job:create"));
  const byType = (await request("/api/audit?resourceType=session", { cookie: admin.cookie })).body?.entries ?? [];
  check("?resourceType= filters", byType.length > 0 && byType.every((e) => e.resourceType === "session"));
  const badFilter = await request("/api/audit?action=job:delete", { cookie: admin.cookie });
  check("unknown audit action -> 400", badFilter.status === 400, String(badFilter.status));
  const auditPage = await request("/admin/audit?action=job:approve", { cookie: admin.cookie });
  check("admin /admin/audit renders filtered entries", auditPage.status === 200 && auditPage.text.includes("Audit log") && auditPage.text.includes("Job approved") && auditPage.text.includes(scheduled.id));
  const supAuditPage = await request("/admin/audit", { cookie: supervisor.cookie });
  check("supervisor /admin/audit -> /forbidden", [302, 307, 308].includes(supAuditPage.status) ? (supAuditPage.headers.get("location") ?? "").includes("/forbidden") : supAuditPage.text.includes("/forbidden"), `${supAuditPage.status}`);
  const adminJobsPage = await request("/jobs", { cookie: admin.cookie });
  check("'Audit log' in the sidebar only with audit:view", adminJobsPage.text.includes("/admin/audit") && !supList.text.includes("/admin/audit"));

  // --- Generated resources (create-wardstack add resource) ---
  for (const name of resources) await resourceChecks(name, { admin, staff });

  // --- Tenancy ---
  if (tenancy === "multi") await multiTenantChecks({ admin, supervisor, staff });
  else await singleTenantChecks({ admin });

  // --- Tampered / foreign tokens ---
  const forged = await request("/api/auth/me", { cookie: `${COOKIE}=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.invalid` });
  if (!devMode) {
    const devName = await request("/api/auth/me", { cookie: `ws_session=${admin.cookie.split("=").slice(1).join("=")}` });
    check("production ignores the unprefixed cookie name", devName.status === 401, String(devName.status));
  }
  check("forged token -> 401", forged.status === 401, String(forged.status));
  const beforeMe = await request("/api/auth/me", { cookie: staff2.cookie });
  const beforeJobs = await request("/api/jobs", { cookie: staff2.cookie });
  check("staff2 session works before logout", beforeMe.status === 200 && beforeJobs.status === 200, `${beforeMe.status}/${beforeJobs.status}`);
  const logout = await request("/api/auth/logout", { method: "POST", cookie: staff2.cookie });
  const replayMe = await request("/api/auth/me", { cookie: staff2.cookie });
  const replayJobs = await request("/api/jobs", { cookie: staff2.cookie });
  check("replaying the cookie after logout -> 401 (server-side revocation)", replayMe.status === 401 && replayJobs.status === 401, `${replayMe.status}/${replayJobs.status}`);
  const cleared = logout.headers.get("set-cookie") ?? "";
  check("logout clears the cookie (empty value, Max-Age=0)", logout.status === 200 && cleared.startsWith(`${COOKIE}=;`) && /max-age=0/i.test(cleared), cleared);
  if (!devMode) check("logout Set-Cookie keeps Secure + Path=/ (required to clear a __Host- cookie)", /;\s*secure/i.test(cleared) && /;\s*path=\//i.test(cleared), cleared);

  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
