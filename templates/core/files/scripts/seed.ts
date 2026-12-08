/**
 * npm run db:seed
 *
 * 1. Syncs permissions.config.ts into the database for every organization (idempotent).
 * 2. Creates ADMIN_EMAIL / ADMIN_PASSWORD as an ADMIN if both are set
 *    (multi-tenant: in the ADMIN_ORGANIZATION organization).
 * 3. Creates demo users, organizations and jobs when SEED_DEMO=true (never in production).
 */
import { authz } from "@/server/authz";
import { closeDb, getDbEnv, store } from "@/server/db";
import { tenancy } from "@/server/tenancy";
import { demoPlan } from "@/server/tenancy/demo";
import { seedDemo } from "@/wardstack/demo";
import { getEnv } from "@/wardstack/env";
import { hashPassword } from "@/wardstack/password";
import { superRoleNames } from "@/wardstack/permissions";

function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "default";
}

async function main() {
  try {
    process.loadEnvFile(".env");
  } catch {
    // No .env file: rely on the real environment (CI, production).
  }
  const env = getEnv();
  getDbEnv();

  console.log("Syncing permissions.config.ts ...");
  const report = await authz.sync(await tenancy.allScopes());
  console.log(`  ${report.permissionsUpserted} permissions synced`);
  if (report.rolesCreated.length) console.log(`  + roles: ${report.rolesCreated.join(", ")}`);
  if (report.permissionsRemoved.length) console.log(`  - removed stale permissions: ${report.permissionsRemoved.join(", ")}`);

  if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD) {
    const email = env.ADMIN_EMAIL.toLowerCase();
    if (!(await store.users.findByEmail(email))) {
      const orgName = env.ADMIN_ORGANIZATION || "Head office";
      const { scope, created } = await tenancy.ensureOrganization({ name: orgName, slug: slugify(orgName) });
      if (created) await authz.initializeScope(scope);
      const user = await store.users.create({
        email,
        name: "Administrator",
        passwordHash: await hashPassword(env.ADMIN_PASSWORD),
        isActive: true,
      });
      await store.members.add(scope, user.id);
      await authz.setUserRoles(scope, user.id, [superRoleNames[0] ?? "ADMIN"]);
      console.log(`  + admin user ${email}`);
    }
  }

  if (env.SEED_DEMO) {
    if (env.NODE_ENV === "production") {
      console.warn("  SEED_DEMO is ignored in production.");
    } else {
      console.log("Seeding demo data ...");
      await seedDemo(store, authz, tenancy, demoPlan);
    }
  }
  console.log("Done.");
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
