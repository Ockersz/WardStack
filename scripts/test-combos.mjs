// Release gate: generate every supported combination and prove it works.
//
//   node scripts/test-combos.mjs                 generate + install (cached) + typecheck + unit tests + build
//   node scripts/test-combos.mjs --no-build      fast loop: generate + install (cached) + typecheck + unit tests
//   node scripts/test-combos.mjs --e2e           ...plus database setup, start server, smoke test
//   node scripts/test-combos.mjs --e2e --browser ...plus real browser test of the forms (dev server)
//   node scripts/test-combos.mjs --only nextjs-tailwind-postgres-rbac-single
//   node scripts/test-combos.mjs --out .tmp/other     (output folder; default .tmp/combos)
//   node scripts/test-combos.mjs --beta               (also test combinations with beta adapters)
//   node scripts/test-combos.mjs --fresh              (ignore cached node_modules and run a cold npm install)
//   node scripts/test-combos.mjs --with-resource      (after install, `create-wardstack add` two resources: see RESOURCES)
//
// A combination is releasable only when this passes with --e2e.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, openSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";

// Upper-case drive letter on Windows: started from a `c:\...` terminal, every path (and the
// node_modules junction into the deps cache) would otherwise be spelled `c:\...`. Vite follows
// the junction, sees the project's files as C:\ and its packages as c:\, and TanStack Start's
// dev handler never registers ("Cannot GET /login").
const root = join(dirname(fileURLToPath(import.meta.url)), "..").replace(/^[a-z](?=:)/, (d) => d.toUpperCase());
const args = process.argv.slice(2);
const browserTest = args.includes("--browser");
const e2e = args.includes("--e2e") || browserTest;
const skipBuild = args.includes("--no-build") && !e2e;
const fresh = args.includes("--fresh");
const withResource = args.includes("--with-resource");
const onlyIdx = args.indexOf("--only");
const only = onlyIdx >= 0 ? args[onlyIdx + 1] : null;
const outIdx = args.indexOf("--out");
const outRoot = outIdx >= 0 ? args[outIdx + 1] : join(root, ".tmp", "combos");
const depsCacheRoot = join(root, ".tmp", "deps-cache");
const isWin = process.platform === "win32";
const COLOR = "#7c3aed";

/**
 * Resources the gate adds with --with-resource. Together they cover every field
 * type, a guarded field, a status, an assignee, and a resource with neither.
 * No spaces: on Windows the arguments go through a shell.
 */
const RESOURCES = [
  ["invoices", "--fields", "title:text,amount:money:guarded,quantity:number?,dueDate:date?,paid:boolean,details:longtext?", "--status", "draft,sent,paid", "--assignee"],
  ["notes", "--fields", "subject:text,body:longtext?"],
];
const supportsResources = (combo) => existsSync(join(root, "templates", "resource", "framework", combo.framework));
const resourceArgs = (combo) => (withResource && supportsResources(combo) ? ["--resources", RESOURCES.map(([name]) => name).join(",")] : []);

function run(cmd, cmdArgs, opts = {}) {
  const started = Date.now();
  const res = spawnSync(cmd, cmdArgs, { stdio: opts.capture ? "pipe" : "inherit", shell: isWin, encoding: "utf8", ...opts });
  const secs = ((Date.now() - started) / 1000).toFixed(1);
  if (res.status !== 0) {
    if (opts.capture) process.stdout.write(`${res.stdout ?? ""}${res.stderr ?? ""}`);
    throw new Error(`"${cmd} ${cmdArgs.join(" ")}" failed (exit ${res.status}) after ${secs}s`);
  }
  return res;
}

function step(name, fn) {
  console.log(`\n=== ${name}`);
  return fn();
}

/**
 * The first port from `start` that nothing listens on. Fixed ports collided with
 * real services (3306 is MySQL's default), and waitFor() would then wait on, or
 * worse be answered by, the wrong server.
 */
async function freePort(start) {
  for (let port = start; port < start + 100; port++) {
    const free = await new Promise((resolve) => {
      const probe = createServer();
      probe.once("error", () => resolve(false));
      probe.listen(port, () => probe.close(() => resolve(true)));
    });
    if (free) return port;
  }
  throw new Error(`No free port in ${start}-${start + 99}`);
}

async function waitFor(url, timeoutMs = 90_000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      const r = await fetch(url, { redirect: "manual" });
      if (r.status < 500) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`Server did not answer at ${url}`);
}

function killTree(child) {
  if (!child?.pid) return;
  if (isWin) spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  else process.kill(-child.pid, "SIGTERM");
}

const listArgs = ["tsx", "cli/src/index.ts", "--list-combos", ...(args.includes("--beta") ? ["--beta"] : [])];
const combos = JSON.parse(run("npx", listArgs, { cwd: root, capture: true }).stdout);
const selected = combos
  .map((c, i) => ({ ...c, id: `${c.framework}-${c.ui}-${c.db}-${c.auth}-${c.tenancy}`, index: i }))
  .filter((c) => !only || c.id === only);
if (!selected.length) {
  console.error(only ? `No combination named ${only}.` : "No combinations found.");
  process.exit(1);
}

function removeDirSafely(dir) {
  // Unlink a junction/symlinked node_modules before rmSync so the shared cache is never touched.
  const nm = join(dir, "node_modules");
  try {
    if (lstatSync(nm).isSymbolicLink()) unlinkSync(nm);
  } catch {}
  rmSync(dir, { recursive: true, force: true });
}

function installWithCache(dir) {
  if (fresh) {
    run("npm", ["install", "--no-audit", "--no-fund", "--prefer-offline"], { cwd: dir });
    return;
  }
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const key = createHash("sha256")
    .update(JSON.stringify({ dependencies: pkg.dependencies ?? {}, devDependencies: pkg.devDependencies ?? {}, engines: pkg.engines ?? {} }))
    .digest("hex")
    .slice(0, 16);
  const cacheDir = join(depsCacheRoot, key);
  const cacheNm = join(cacheDir, "node_modules");
  const readyFile = join(cacheDir, ".ready");

  if (!existsSync(readyFile) || !existsSync(cacheNm)) {
    rmSync(cacheDir, { recursive: true, force: true });
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(
      join(cacheDir, "package.json"),
      JSON.stringify({ name: `wardstack-cache-${key}`, private: true, dependencies: pkg.dependencies, devDependencies: pkg.devDependencies }, null, 2),
    );
    console.log(`(cache miss ${key} -> installing once into .tmp/deps-cache/${key})`);
    run("npm", ["install", "--no-audit", "--no-fund", "--prefer-offline"], { cwd: cacheDir });
    writeFileSync(readyFile, new Date().toISOString());
  } else {
    console.log(`(cache hit ${key} -> linking node_modules)`);
  }
  symlinkSync(cacheNm, join(dir, "node_modules"), isWin ? "junction" : "dir");
}

const results = [];
for (const combo of selected) {
  const dir = join(outRoot, combo.id);
  // Each combination gets its own ports (skipping any that are taken), so runs never collide.
  const appPort = await freePort(3200 + combo.index * 10);
  let server;
  const started = Date.now();
  try {
    console.log(`\n##### ${combo.id}`);
    if (existsSync(join(dir, "docker-compose.yml"))) spawnSync("docker", ["compose", "down", "-v"], { cwd: dir, stdio: "ignore", shell: isWin });
    removeDirSafely(dir);

    step("generate", () =>
      run("npx", ["tsx", "cli/src/index.ts", dir, "--brand", "Combo Test", "--color", COLOR,
        "--framework", combo.framework, "--ui", combo.ui, "--db", combo.db, "--auth", combo.auth, "--tenancy", combo.tenancy,
        "--yes", "--no-install", "--no-git"], { cwd: root, capture: true }));
    step("install", () => installWithCache(dir));
    if (withResource && supportsResources(combo)) {
      step("add resources", () => {
        for (const spec of RESOURCES) run("npx", ["tsx", join(root, "cli", "src", "index.ts"), "add", "resource", ...spec, "-y"], { cwd: dir });
      });
    }
    step("typecheck", () => run("npm", ["run", "typecheck"], { cwd: dir }));
    step("unit tests", () => run("npm", ["test"], { cwd: dir }));
    if (!skipBuild) step("build", () => run("npm", ["run", "build"], { cwd: dir }));

    if (e2e) {
      // Give each combination its own database port so runs never collide. Probed here, just
      // before Docker binds it (not before the build, minutes earlier), and kept below the
      // ephemeral ranges (Linux 32768-60999, Windows 49152-65535): a port in those can be
      // taken by any outgoing connection in between ("address already in use" on CI).
      const dbPort = await freePort(15400 + combo.index * 10);
      const envPath = join(dir, ".env");
      let env = readFileSync(envPath, "utf8");
      env = env.replace(/^POSTGRES_PORT=.*$/m, `POSTGRES_PORT=${dbPort}`).replace(/localhost:5432\//g, `localhost:${dbPort}/`);
      writeFileSync(envPath, env);

      step("setup (database, migrations, seed)", () => run("npm", ["run", "setup"], { cwd: dir }));
      step("setup again (must be idempotent)", () => run("npm", ["run", "db:seed"], { cwd: dir }));
      await step("start server", async () => {
        // Server output goes to a log next to the project (never inside it: Tailwind and Vite
        // watch project files, and a log there makes the dev server rebuild in a loop).
        const out = openSync(`${dir}.server-start.log`, "w");
        server = spawn("npm", ["run", "start"], { cwd: dir, shell: isWin, detached: !isWin, stdio: ["ignore", out, out], env: { ...process.env, PORT: String(appPort) } });
        await waitFor(`http://localhost:${appPort}/login`);
      });
      step("smoke test", () => run("node", [join(root, "tests", "smoke.mjs"), `http://localhost:${appPort}`, "--expect-color", COLOR, "--tenancy", combo.tenancy, "--auth", combo.auth, ...resourceArgs(combo)], { cwd: root }));

      if (browserTest) {
        killTree(server);
        const devPort = await freePort(appPort + 5);
        await step("start dev server", async () => {
          const out = openSync(`${dir}.server-dev.log`, "w");
          server = spawn("npm", ["run", "dev"], { cwd: dir, shell: isWin, detached: !isWin, stdio: ["ignore", out, out], env: { ...process.env, PORT: String(devPort) } });
          await waitFor(`http://localhost:${devPort}/login`, 180_000);
        });
        step("browser test", () => run("node", [join(root, "tests", "browser.mjs"), `http://localhost:${devPort}`, "--tenancy", combo.tenancy, "--auth", combo.auth, ...resourceArgs(combo)], { cwd: dir }));
      }
    }
    results.push({ id: combo.id, ok: true, secs: (Date.now() - started) / 1000 });
  } catch (e) {
    console.error(`\n!!! ${combo.id}: ${e.message}`);
    results.push({ id: combo.id, ok: false, secs: (Date.now() - started) / 1000, error: e.message });
  } finally {
    killTree(server);
    if (e2e && existsSync(join(dir, "docker-compose.yml"))) spawnSync("docker", ["compose", "down", "-v"], { cwd: dir, stdio: "ignore", shell: isWin });
  }
}

console.log("\n##### Results");
for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.id}  (${r.secs.toFixed(0)}s)${r.error ? `  ${r.error}` : ""}`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
