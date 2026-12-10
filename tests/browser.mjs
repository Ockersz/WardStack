// Browser test: drives the real forms (server actions) in a seeded app running in DEVELOPMENT mode.
// Usage: node tests/browser.mjs http://localhost:3300 [--tenancy single|multi] [--auth rbac|abac|rebac] [--resources invoices,notes]
// Uses an installed Edge or Chrome via playwright-core (no browser download).
import { chromium, request } from "playwright-core";

const base = process.argv[2] ?? "http://localhost:3000";
const tenancyArg = process.argv.indexOf("--tenancy");
const tenancy = tenancyArg > 0 ? process.argv[tenancyArg + 1] : "single";
const authArg = process.argv.indexOf("--auth");
const auth = authArg > 0 ? process.argv[authArg + 1] : "rbac";
const ACCESS_PAGE = { abac: "/admin/policies", rebac: "/admin/teams" }[auth] ?? "/admin/roles";
const ACCESS_LINK = { abac: "Policies", rebac: "Teams" }[auth] ?? "Roles & permissions";
// Resources added with `create-wardstack add resource` (the harness's --with-resource, see RESOURCES there).
const resourcesArg = process.argv.indexOf("--resources");
const resources = resourcesArg > 0 ? process.argv[resourcesArg + 1].split(",").filter(Boolean) : [];
let passes = 0;
let failures = 0;
function check(name, ok, detail = "") {
  if (ok) {
    passes++;
    console.log(`  ok   ${name}`);
  } else {
    failures++;
    console.log(`  FAIL ${name}${detail ? `  -> ${detail}` : ""}`);
  }
}

async function launch() {
  for (const channel of ["msedge", "chrome"]) {
    try {
      return await chromium.launch({ channel, headless: true });
    } catch {}
  }
  throw new Error("No installed Edge or Chrome found for playwright-core.");
}

const browser = await launch();
const page = await browser.newPage({ colorScheme: "light" });
// Delete buttons ask window.confirm(): accept, and count, so a check can tell a confirmation was shown.
let dialogsAccepted = 0;
page.on("dialog", (dialog) => {
  dialogsAccepted++;
  void dialog.accept();
});
// Console errors and uncaught exceptions, e.g. React hydration mismatches. Failed
// HTTP loads are expected: the test opens 403/404 pages on purpose.
const pageErrors = [];
const firstLine = (s) => String(s).split(/\r?\n/)[0].slice(0, 200);
function watchErrors(p, label = "") {
  p.on("pageerror", (e) => pageErrors.push(`${label}exception: ${firstLine(e.message)}`));
  p.on("console", (m) => {
    const text = m.text();
    const relevant = m.type() === "error" || (m.type() === "warning" && /hydrat|did not match|mismatch/i.test(text));
    if (!relevant || /Failed to load resource/.test(text)) return;
    const detail = /hydrat|did not match|mismatch/i.test(text) ? text.replace(/\s+/g, " ").slice(0, 1500) : firstLine(text);
    pageErrors.push(`${label}${m.type()} on ${new URL(p.url()).pathname}: ${detail}`);
  });
}
watchErrors(page);

/** Relative luminance (0 dark .. 1 light) of an element's computed color or background. */
async function luminanceOf(p, selector, property) {
  return p
    .locator(selector)
    .first()
    .evaluate((el, prop) => {
      const m = getComputedStyle(el)[prop].match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0];
      const [r, g, b] = m.slice(0, 3).map((c) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }, property);
}

/**
 * Color modes. The generated config uses colorMode "system", so a browser set to
 * dark gets dark pages (CSS only: no script, no hydration warning) and a light one
 * light pages. Runs in its own context, with its own session.
 */
async function colorModeChecks() {
  check("light browser: light page", (await luminanceOf(page, "body", "backgroundColor")) > 0.8);

  // The Theme menu: switches at once, survives a reload (cookie, rendered by the server).
  const theme = page.getByLabel("Theme", { exact: true });
  const htmlTheme = () => page.locator("html").getAttribute("data-theme");
  await page.waitForFunction((el) => Object.keys(el).some((k) => k.startsWith("__reactFiber$")), await theme.elementHandle());
  await theme.selectOption("dark");
  await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  check("Theme menu: Dark switches the page at once", (await luminanceOf(page, "body", "backgroundColor")) < 0.05);
  await page.reload();
  check("Theme menu: Dark is rendered by the server after a reload", (await htmlTheme()) === "dark" && (await theme.inputValue()) === "dark");
  check("Theme menu: still dark after the reload", (await luminanceOf(page, "body", "backgroundColor")) < 0.05);
  await page.waitForFunction((el) => Object.keys(el).some((k) => k.startsWith("__reactFiber$")), await theme.elementHandle());
  await theme.selectOption("");
  await page.waitForFunction(() => !document.documentElement.hasAttribute("data-theme"));
  check("Theme menu: back to System follows the (light) browser", (await luminanceOf(page, "body", "backgroundColor")) > 0.8);
  await page.reload();
  check("Theme menu: System is remembered (no data-theme)", (await htmlTheme()) === null && (await theme.inputValue()) === "");
  const context = await browser.newContext({ colorScheme: "dark" });
  const dark = await context.newPage();
  watchErrors(dark, "[dark] ");
  dark.setDefaultTimeout(60_000);
  dark.setDefaultNavigationTimeout(120_000);
  try {
    await dark.goto(`${base}/login`);
    check("dark browser: Theme menu on the login page", await dark.getByLabel("Theme", { exact: true }).isVisible());
    await dark.getByLabel("Email").fill("admin@demo.com");
    await dark.getByLabel("Password").fill("demo1234");
    await dark.getByRole("button", { name: "Sign in" }).click();
    await dark.waitForURL("**/jobs");
    check("dark browser: page background is dark", (await luminanceOf(dark, "body", "backgroundColor")) < 0.05);
    check("dark browser: heading text is light", (await luminanceOf(dark, "h1", "color")) > 0.5);
    check("dark browser: table text is readable", (await luminanceOf(dark, "td", "color")) > 0.3);
    await dark.goto(`${base}${ACCESS_PAGE}`);
    await dark.getByRole("heading", { level: 1 }).waitFor();
    check(`dark browser: ${ACCESS_PAGE} is dark`, (await luminanceOf(dark, "body", "backgroundColor")) < 0.05);
    await dark.goto(`${base}/admin/users/new`);
    await dark.getByLabel("Email").waitFor();
    check("dark browser: input text is light", (await luminanceOf(dark, 'input[name="email"]', "color")) > 0.5);
  } finally {
    await context.close();
  }
}
// `next dev` draws its indicator (a <nextjs-portal>) over the bottom-left corner,
// where the sidebar's "Log out" button is. It is not part of the app: hide it so
// clicks reach the page, whatever the UI kit's button sizes are.
await page.addInitScript(() => {
  document.addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    style.textContent = "nextjs-portal { display: none !important; }";
    document.head.appendChild(style);
  });
});
page.setDefaultTimeout(60_000);
page.setDefaultNavigationTimeout(120_000);

const logout = async () => {
  await page.getByRole("button", { name: "Log out" }).click();
  await page.waitForURL("**/login");
};
const quickLogin = async (label) => {
  await page.getByRole("button", { name: label, exact: true }).click();
  await page.waitForURL("**/jobs");
};

/**
 * Ticks or unticks a checkbox once React has hydrated it. A click on server-rendered
 * HTML before hydration can be undone by hydration (MUI checkboxes are controlled
 * internally): Playwright then reports "Clicking the checkbox did not change its state".
 */
async function setChecked(locator, value) {
  await hydrated(locator);
  await locator.setChecked(value);
}

/**
 * Waits until React has hydrated this element. After a full page load, a TanStack
 * Start form does nothing until its JavaScript runs (it has no HTML fallback), so a
 * test clicking sooner, on a slow machine, loses the click.
 */
async function hydrated(locator) {
  await locator.waitFor();
  await page.waitForFunction((el) => Object.keys(el).some((k) => k.startsWith("__reactFiber$")), await locator.elementHandle());
  return locator;
}

/**
 * Gives (or takes back) STAFF these permissions in the active organization, the
 * way an admin would: the Role Matrix (RBAC, ReBAC) or an allow policy for the
 * STAFF role (ABAC). Owner is logged in.
 */
async function grantStaff(slugs, grant, policyName) {
  if (auth === "abac") {
    await page.goto(`${base}/admin/policies`);
    if (grant) {
      await page.getByLabel("Name", { exact: true }).fill(policyName);
      await page.getByLabel("Effect").selectOption("allow");
      for (const slug of slugs) await setChecked(page.getByLabel(slug, { exact: true }), true);
      await page.getByLabel("Condition 1: attribute").selectOption("roles");
      await page.getByLabel("Condition 1: operator").selectOption("includes");
      await page.getByLabel("Condition 1: value").fill("STAFF");
      await page.getByRole("button", { name: "Create policy" }).click();
      await page.getByText(`Policy "${policyName}" created.`).waitFor();
    } else {
      await page.getByRole("button", { name: `Delete ${policyName}`, exact: true }).click();
      await page.getByRole("button", { name: `Delete ${policyName}`, exact: true }).waitFor({ state: "detached" });
    }
    return;
  }
  await page.goto(`${base}/admin/roles`);
  for (const slug of slugs) await setChecked(page.getByLabel(`STAFF: ${slug}`, { exact: true }), grant);
  await page.getByRole("button", { name: "Save permissions" }).click();
  await page.getByText("Permissions saved.").waitFor();
}

/**
 * The generated Invoices pages (create-wardstack add resource, see RESOURCES in
 * scripts/test-combos.mjs): every field type through the real form, a guarded
 * field, assignee visibility, delete and the audit log. Owner is logged in; ends
 * logged in as Owner.
 */
async function invoiceChecks(stamp) {
  const title = `Browser invoice ${stamp}`;
  const policyName = `Browser staff invoices ${stamp}`;
  await page.getByRole("link", { name: "Invoices" }).click();
  await page.waitForURL("**/invoices");
  check("Invoices is in the sidebar and opens the list", true);

  await page.getByRole("link", { name: "New invoice" }).first().click();
  await page.waitForURL("**/invoices/new");
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Quantity").fill("3");
  await page.getByLabel("Due date").fill("2027-01-15");
  await setChecked(page.getByLabel("Paid", { exact: true }), true);
  await page.getByLabel("Status").selectOption("sent");
  await page.getByLabel("Assignee").selectOption({ label: "Fran Field" });
  await page.getByLabel("Details").fill("Made by the browser test.");
  await page.getByLabel("Amount (USD)").fill("99.95");
  await page.getByRole("button", { name: "Create invoice" }).click();
  await page.waitForURL(/\/invoices\/[0-9a-f-]{36}$/);
  const invoiceUrl = page.url();
  const invoiceId = invoiceUrl.split("/").pop();
  check("invoice created and redirected to its page", (await page.getByRole("heading", { level: 1 }).textContent())?.includes(title));
  check(
    "every field type saved (text, number, date, boolean, status, assignee, money)",
    (await page.getByLabel("Quantity").inputValue()) === "3" &&
      (await page.getByLabel("Due date").inputValue()) === "2027-01-15" &&
      (await page.getByLabel("Paid", { exact: true }).isChecked()) &&
      (await page.getByLabel("Status").inputValue()) === "sent" &&
      (await page.getByLabel("Amount (USD)").inputValue()) === "99.95",
  );

  await page.getByLabel("Title").fill(`${title} (edited)`);
  await setChecked(page.getByLabel("Paid", { exact: true }), false);
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByText("Changes saved.").waitFor();
  check("invoice edit saved", (await page.getByRole("heading", { level: 1 }).textContent())?.includes("(edited)"));
  check("unticked checkbox shows the saved value", !(await page.getByLabel("Paid", { exact: true }).isChecked()));
  await page.reload();
  check("unticked checkbox persisted", !(await page.getByLabel("Paid", { exact: true }).isChecked()));

  // Bypass the browser's own required check to prove the server validates too.
  // After hydration: changing server-rendered HTML first would be a hydration mismatch.
  const titleInput = await hydrated(page.getByLabel("Title"));
  await titleInput.evaluate((el) => el.removeAttribute("required"));
  await page.getByLabel("Title").fill("");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByText("Please fix the highlighted fields.").waitFor();
  check("empty title shows the server's field error", true);

  // One more invoice, assigned to nobody: staff must not see it.
  const other = await page.request.post(`${base}/api/invoices`, { data: { title: `Unassigned invoice ${stamp}` } });
  check("unassigned invoice created through the API", other.status() === 201, String(other.status()));
  const otherId = (await other.json()).invoice?.id;

  await grantStaff(["invoices:view", "invoices:edit"], true, policyName);
  await logout();
  await quickLogin("Field staff");
  await page.getByRole("link", { name: "Invoices" }).click();
  await page.waitForURL("**/invoices");
  check("staff sees the invoice assigned to them", await page.getByRole("link", { name: `${title} (edited)` }).isVisible());
  check("staff does not see an unassigned invoice", (await page.getByText(`Unassigned invoice ${stamp}`).count()) === 0);
  check("staff has no New invoice button (no invoices:create)", (await page.getByRole("link", { name: "New invoice" }).count()) === 0);
  await page.goto(invoiceUrl);
  await hydrated(page.getByRole("button", { name: "Save changes" }));
  check("guarded Amount is disabled for staff (no invoices:edit_amount)", await page.getByLabel("Amount (USD)").isDisabled());
  check("the rest stays editable (invoices:edit)", !(await page.getByLabel("Title").isDisabled()));
  check("staff has no Delete button (no invoices:delete)", (await page.getByRole("button", { name: "Delete invoice" }).count()) === 0);
  await page.getByLabel("Title").fill(`${title} (staff)`);
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByText("Changes saved.").waitFor();
  check("staff edit saved", (await page.getByRole("heading", { level: 1 }).textContent())?.includes("(staff)"));
  await page.goto(`${base}/invoices/${otherId}`);
  await page.getByText(/not found/i).first().waitFor();
  check("staff opening an unassigned invoice gets the 404 page", true);

  await logout();
  await quickLogin("Owner");
  await grantStaff(["invoices:view", "invoices:edit"], false, policyName);
  await page.goto(invoiceUrl);
  await hydrated(page.getByRole("button", { name: "Delete invoice" }));
  const dialogsBefore = dialogsAccepted;
  await page.getByRole("button", { name: "Delete invoice" }).click();
  await page.waitForURL((url) => url.pathname.endsWith("/invoices"));
  check("deleting asked for a confirmation", dialogsAccepted === dialogsBefore + 1, String(dialogsAccepted - dialogsBefore));
  check("invoice deleted after confirming", (await page.getByText(`${title} (staff)`).count()) === 0);
  await page.request.delete(`${base}/api/invoices/${otherId}`);

  await page.goto(`${base}/admin/audit?action=invoice:delete`);
  check("the deletion is in the audit log", await page.getByText(invoiceId).first().isVisible());
  await page.goto(`${base}/admin/audit?action=invoice:update`);
  check("the staff edit is in the audit log", await page.getByText("staff@demo.com").first().isVisible());
}

/** The generated Notes pages: a resource with no status, assignee or guarded field. Owner is logged in. */
async function noteChecks(stamp) {
  const subject = `Browser note ${stamp}`;
  await page.getByRole("link", { name: "Notes" }).click();
  await page.waitForURL("**/notes");
  await page.getByRole("link", { name: "New note" }).first().click();
  await page.waitForURL("**/notes/new");
  await page.getByLabel("Subject").fill(subject);
  await page.getByRole("button", { name: "Create note" }).click();
  await page.waitForURL(/\/notes\/[0-9a-f-]{36}$/);
  check("note created", (await page.getByRole("heading", { level: 1 }).textContent())?.includes(subject));
  const dialogsBefore = dialogsAccepted;
  await page.getByRole("button", { name: "Delete note" }).click();
  await page.waitForURL((url) => url.pathname.endsWith("/notes"));
  check("deleting asked for a confirmation", dialogsAccepted === dialogsBefore + 1, String(dialogsAccepted - dialogsBefore));
  check("note deleted", (await page.getByText(subject).count()) === 0);
}

/** The Role Matrix, RBAC and ReBAC (Owner is logged in). */
async function roleMatrixChecks() {
  await page.goto(`${base}/admin/roles`);
  check("ADMIN column is locked", await page.getByLabel("ADMIN: jobs:view", { exact: true }).isDisabled());
  const staffComplete = page.getByLabel("STAFF: jobs:complete", { exact: true });
  check("STAFF has jobs:complete before", await staffComplete.isChecked());
  await setChecked(staffComplete, false);
  await page.getByRole("button", { name: "Save permissions" }).click();
  await page.getByText("Permissions saved.").waitFor();
  await page.reload();
  check("matrix change persisted (STAFF lost jobs:complete)", !(await page.getByLabel("STAFF: jobs:complete", { exact: true }).isChecked()));
  await setChecked(page.getByLabel("STAFF: jobs:complete", { exact: true }), true);
  await page.getByRole("button", { name: "Save permissions" }).click();
  await page.getByText("Permissions saved.").waitFor();
  await page.reload();
  check("matrix change reverted", await page.getByLabel("STAFF: jobs:complete", { exact: true }).isChecked());
}

/** ABAC: attributes, the attribute policy, deny-overrides-allow and the locked policy (Owner is logged in, on /admin/users). */
async function abacChecks(email, userName) {
  await page.getByRole("link", { name: userName }).click();
  await page.waitForURL(/\/admin\/users\/[0-9a-f-]{36}$/);
  await page.getByLabel("Department").selectOption("finance");
  await page.getByLabel("Clearance level").selectOption("3");
  await page.getByRole("button", { name: "Save user" }).click();
  await page.getByText("User saved.").waitFor();
  await page.reload();
  check("attributes saved (finance, clearance 3)", (await page.getByLabel("Department").inputValue()) === "finance" && (await page.getByLabel("Clearance level").inputValue()) === "3");

  // The new user's effective permissions, from a separate cookie jar (the Owner stays logged in here).
  const api = await request.newContext({ baseURL: base });
  // A GET may be retried: a dev server can close an idle keep-alive socket just as it is
  // reused (ECONNRESET, the only error maxRetries retries). Logins and changes are never retried.
  const caps = async () => (await (await api.get("/api/auth/me", { maxRetries: 2 })).json()).capabilities ?? [];
  const login = await api.post("/api/auth/login", { data: { email, password: "secret123" } });
  check("new user can log in", login.ok(), String(login.status()));
  const granted = await caps();
  check("attribute policy grants jobs:edit_pricing on top of STAFF", granted.includes("jobs:edit_pricing") && granted.includes("jobs:complete") && !granted.includes("jobs:approve"), JSON.stringify(granted));

  await page.goto(`${base}/admin/policies`);
  check("locked super-role policy has no buttons", (await page.getByText("Role: ADMIN").first().isVisible()) && (await page.getByRole("button", { name: "Delete Role: ADMIN" }).count()) === 0);
  await page.getByLabel("Name", { exact: true }).fill("Browser deny");
  await page.getByLabel("Effect").selectOption("deny");
  await setChecked(page.getByLabel("jobs:complete", { exact: true }), true);
  await page.getByLabel("Condition 1: attribute").selectOption("department");
  await page.getByLabel("Condition 1: operator").selectOption("eq");
  await page.getByLabel("Condition 1: value").fill("finance");
  await page.getByRole("button", { name: "Create policy" }).click();
  await page.getByText('Policy "Browser deny" created.').waitFor();
  await page.getByRole("button", { name: "Deactivate Browser deny", exact: true }).waitFor();
  check("deny policy created and listed", true);
  const denied = await caps();
  check("deny overrides allow (jobs:complete removed, the rest kept)", !denied.includes("jobs:complete") && denied.includes("jobs:view") && denied.includes("jobs:edit_pricing"), JSON.stringify(denied));

  await page.getByRole("button", { name: "Deactivate Browser deny", exact: true }).click();
  await page.getByRole("button", { name: "Activate Browser deny", exact: true }).waitFor();
  const reactivated = await caps();
  check("an inactive deny policy no longer applies", reactivated.includes("jobs:complete"), JSON.stringify(reactivated));
  await page.getByRole("button", { name: "Delete Browser deny", exact: true }).click();
  await page.getByRole("button", { name: "Delete Browser deny", exact: true }).waitFor({ state: "detached" });
  check("policy deleted", (await page.getByRole("button", { name: "Activate Browser deny", exact: true }).count()) === 0);
  await api.dispose();
  await page.goto(`${base}/admin/users`);
}

/** ReBAC: a team, its people and a shared job, checked from the new user's side (Owner is logged in). */
async function rebacChecks(email, userName, jobUrl, stamp) {
  const teamName = `Browser team ${stamp}`;
  const jobTitle = "Browser test job (edited)";
  const jobId = jobUrl.split("/").pop();
  await page.getByRole("link", { name: "Teams" }).click();
  await page.waitForURL("**/admin/teams");
  check("demo team is listed", await page.getByRole("link", { name: "Field crew" }).isVisible());
  await page.getByLabel("Team name").fill(teamName);
  await page.getByRole("button", { name: "Create team" }).click();
  await page.getByText(`Team "${teamName}" created.`).waitFor();
  await page.getByRole("link", { name: teamName }).click();
  await page.waitForURL(/\/admin\/teams\/[0-9a-f-]{36}$/);
  check("own row in a team is read-only", await page.getByLabel("Olivia Owner is a member", { exact: true }).isDisabled());

  await setChecked(page.getByLabel(`${userName} is a member`, { exact: true }), true);
  await page.getByRole("button", { name: "Save people" }).click();
  await page.getByText("People saved.").waitFor();
  await page.reload();
  check("team member saved", await page.getByLabel(`${userName} is a member`, { exact: true }).isChecked());

  // The new user's view, from a separate cookie jar (the Owner stays logged in here).
  const api = await request.newContext({ baseURL: base });
  const login = await api.post("/api/auth/login", { data: { email, password: "secret123" } });
  check("new user can log in", login.ok(), String(login.status()));
  // A GET may be retried: a dev server can close an idle keep-alive socket just as it is reused (ECONNRESET only).
  const jobStatus = async () => (await api.get(`/api/jobs/${jobId}`, { maxRetries: 2 })).status();
  check("before sharing, the job is hidden from the member (404)", (await jobStatus()) === 404);

  await page.getByLabel("Share a job").selectOption({ label: jobTitle });
  await page.getByRole("button", { name: "Share job" }).click();
  await page.getByText("Job shared with the team.").waitFor();
  await page.getByRole("button", { name: `Stop sharing ${jobTitle}` }).waitFor();
  check("shared with the team, the member can open the job", (await jobStatus()) === 200);

  await page.getByRole("button", { name: `Stop sharing ${jobTitle}` }).click();
  await page.getByRole("button", { name: `Stop sharing ${jobTitle}` }).waitFor({ state: "detached" });
  check("after unsharing, the job is hidden again (404)", (await jobStatus()) === 404);
  await api.dispose();

  await page.getByRole("button", { name: `Delete team ${teamName}` }).click();
  await page.waitForURL((url) => url.pathname.endsWith("/admin/teams"));
  check("team deleted", (await page.getByRole("link", { name: teamName }).count()) === 0);
  await page.goto(`${base}/admin/users`);
}

try {
  console.log(`Browser testing ${base}`);

  // Login form
  await page.goto(`${base}/login`);
  check("quick login shown in development", await page.getByText("Quick login (development only)").isVisible());
  await page.getByLabel("Email").fill("supervisor@demo.com");
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByText("Invalid email or password.").waitFor();
  check("wrong password shows an error", true);
  check("email is kept after a failed login", (await page.getByLabel("Email").inputValue()) === "supervisor@demo.com");
  await page.getByLabel("Password").fill("demo1234");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/jobs");
  check("supervisor logs in through the form", true);

  // Create + edit a job (server actions)
  await page.getByRole("link", { name: "New job" }).first().click();
  await page.waitForURL("**/jobs/new");
  await page.getByLabel("Title").fill("Browser test job");
  await page.getByLabel("Customer").fill("Playwright Ltd");
  await page.getByLabel("Address").fill("1 Automation Way");
  await page.getByLabel("Assignee").selectOption({ label: "Fran Field" });
  await page.getByLabel("Price (USD)").fill("150.50");
  await page.getByRole("button", { name: "Create job" }).click();
  await page.waitForURL(/\/jobs\/[0-9a-f-]{36}$/);
  const jobUrl = page.url();
  check("job created and redirected to its page", true);
  check("price saved as 150.50", (await page.getByLabel("Price (USD)").inputValue()) === "150.50");
  await page.getByLabel("Title").fill("Browser test job (edited)");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByText("Changes saved.").waitFor();
  check("job edit saved", (await page.getByRole("heading", { level: 1 }).textContent())?.includes("(edited)"));

  // Bypass the browser's own min="0" check to prove the server validates too.
  await page.getByLabel("Price (USD)").evaluate((el) => el.removeAttribute("min"));
  await page.getByLabel("Price (USD)").fill("-5");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByText("Please fix the highlighted fields.").waitFor();
  check("invalid price shows the server's field error", await page.getByText("Enter a price like 120.00").isVisible());

  // Staff: read-only fields, can complete
  await logout();
  await quickLogin("Field staff");
  check("staff quick login works", true);
  check("staff sidebar has no Users link", (await page.getByRole("link", { name: "Users" }).count()) === 0);
  await page.goto(jobUrl);
  check("staff sees both fieldsets disabled", (await page.locator("fieldset[disabled]").count()) === 2);
  check("staff has no Save button", (await page.getByRole("button", { name: "Save changes" }).count()) === 0);
  await page.getByRole("button", { name: "Mark as completed" }).click();
  await page.getByText("Job marked as completed.").waitFor();
  check("staff marks job completed", true);

  // Supervisor approves
  await logout();
  await quickLogin("Supervisor");
  await page.goto(jobUrl);
  await page.getByRole("button", { name: "Approve job" }).click();
  await page.getByText("Job approved.").waitFor();
  await page.getByText("This job is approved and locked.").waitFor();
  check("supervisor approves; job becomes locked", (await page.locator("fieldset[disabled]").count()) === 2);

  await logout();
  await quickLogin("Owner");
  if (auth === "rbac" || auth === "rebac") await roleMatrixChecks();

  // Owner: create a user
  const stamp = Date.now();
  const email = `browser-${stamp}@demo.com`;
  const userName = `Browser User ${stamp}`; // unique, so the test can run again on the same database
  await page.goto(`${base}/admin/users/new`);
  await page.getByLabel("Name").fill(userName);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("secret123");
  await page.getByRole("button", { name: "Create user" }).click();
  await page.waitForURL("**/admin/users");
  check("new user appears in the list", await page.getByText(email).isVisible());
  if (auth === "abac") await abacChecks(email, userName);
  if (auth === "rebac") await rebacChecks(email, userName, jobUrl, stamp);
  if (resources.includes("invoices")) await invoiceChecks(stamp);
  if (resources.includes("notes")) await noteChecks(stamp);
  if (resources.length) await page.goto(`${base}/admin/users`);

  // Owner: audit log, filtered through the real GET form.
  await page.getByRole("link", { name: "Audit log" }).click();
  await page.waitForURL("**/admin/audit");
  // A client-side navigation from Users: the sidebar must follow it (a layout stays mounted).
  const current = page.locator('a[aria-current="page"]');
  await current.filter({ hasText: "Audit log" }).waitFor({ timeout: 5000 }).catch(() => {});
  check("sidebar marks Audit log as current after navigating", (await current.count()) === 1 && (await current.innerText()).includes("Audit log"), await current.allInnerTexts().then((t) => t.join(", ")));
  await page.getByLabel("Action").selectOption("user:create");
  await page.getByRole("button", { name: "Filter" }).click();
  await page.waitForURL(/action=user%3Acreate/);
  check("audit filter shows the new user's creation", await page.getByText(email).first().isVisible());
  check("audit filter keeps the selected action", (await page.getByLabel("Action").inputValue()) === "user:create");
  check("password never appears in the audit log", (await page.getByText("secret123").count()) === 0);
  const accessAction = auth === "rebac" ? "team:update" : "roles:update";
  await page.getByLabel("Action").selectOption(accessAction);
  await page.getByRole("button", { name: "Filter" }).click();
  await page.waitForURL(new RegExp(`action=${encodeURIComponent(accessAction)}`));
  if (auth === "abac") check("policy changes are in the audit log", await page.getByText("policy: Browser deny").first().isVisible());
  else if (auth === "rebac") check("team changes are in the audit log", await page.getByText(`team: Browser team ${stamp}`).first().isVisible());
  else check("role matrix change is in the audit log", await page.getByText("-jobs:complete").first().isVisible());
  await page.getByRole("link", { name: "Clear" }).click();
  await page.waitForURL((url) => url.pathname.endsWith("/admin/audit") && !url.search);
  check("Clear resets the filter", (await page.getByLabel("Action").inputValue()) === "");
  await page.goto(`${base}/admin/users`);

  // Owner cannot change their own access (nor, with ABAC, their own attributes)
  await page.getByRole("link", { name: "Olivia Owner" }).click();
  await page.waitForURL(/\/admin\/users\/[0-9a-f-]{36}$/);
  check("own access fieldset is disabled", (await page.locator("fieldset[disabled]").count()) === (auth === "abac" ? 2 : 1));
  if (tenancy === "multi") {
    // Someone who also belongs to South: North's admin cannot change their name or password.
    await page.goto(`${base}/admin/users`);
    await page.getByRole("link", { name: "Sam Supervisor" }).click();
    await page.waitForURL(/\/admin\/users\/[0-9a-f-]{36}$/);
    check("profile of a member of another organization is locked", await page.getByLabel("Name").isDisabled());
    check("their roles in this organization stay editable", !(await page.getByLabel("Active (can sign in)").isDisabled()));

    // Organization switcher: ADMIN in North -> STAFF in South.
    await page.goto(`${base}/jobs`);
    check("organization switcher shown", await page.getByLabel("Organization").isVisible());
    check("North shows North jobs", await page.getByText("Deep clean: 3-bed apartment").first().isVisible());
    await page.getByLabel("Organization").selectOption({ label: "South Branch" });
    await page.getByRole("button", { name: "Switch" }).click();
    await page.getByText("South: kitchen deep clean").first().waitFor();
    check("South shows only South jobs", (await page.getByText("Deep clean: 3-bed apartment").count()) === 0);
    check("STAFF in South: no Users link", (await page.getByRole("link", { name: "Users" }).count()) === 0);
    check(`STAFF in South: no ${ACCESS_LINK} link`, (await page.getByRole("link", { name: ACCESS_LINK }).count()) === 0);
    await page.goto(`${base}${ACCESS_PAGE}`);
    await page.waitForURL("**/forbidden");
    check(`STAFF in South: ${ACCESS_PAGE} is forbidden`, true);
    await page.goto(`${base}/jobs`);
    await page.getByLabel("Organization").selectOption({ label: "North Branch" });
    await page.getByRole("button", { name: "Switch" }).click();
    await page.getByRole("link", { name: "Users" }).waitFor();
    check("switching back to North restores admin links", true);
  } else {
    check("no organization switcher", (await page.getByLabel("Organization").count()) === 0);
  }
  await colorModeChecks();
  check("no console errors or hydration warnings", pageErrors.length === 0, [...new Set(pageErrors)].slice(0, 5).join(" | "));
} catch (e) {
  failures++;
  console.log(`  FAIL unexpected error: ${e.message.split("\n")[0]}`);
  await page.screenshot({ path: "browser-failure.png", fullPage: true }).catch(() => {});
} finally {
  await browser.close();
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
