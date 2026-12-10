import type { AuthModel, DataStore, TenancyRuntime } from "./contracts";
import { hashPassword } from "./password";

/** Demo accounts for showing each role's perspective to a client. Development only. */
export const DEMO_PASSWORD = "demo1234";

/** Global identities. Their roles come from the tenancy adapter's demo plan. */
export const DEMO_USERS = [
  { email: "admin@demo.com", name: "Olivia Owner", label: "Owner" },
  { email: "supervisor@demo.com", name: "Sam Supervisor", label: "Supervisor" },
  { email: "staff@demo.com", name: "Fran Field", label: "Field staff" },
  { email: "staff2@demo.com", name: "Theo Tech", label: "Field staff 2" },
] as const;

export interface DemoJob {
  title: string;
  customerName: string;
  address: string;
  /** Days from today and hour of day. */
  day: number;
  hour: number;
  priceCents: number | null;
  /** Email of a demo user who is a member of the same organization. */
  assignee: string | null;
  notes: string | null;
  completed?: boolean;
}

/** One organization's demo data. Single-tenant plans have exactly one (its name is ignored). */
export interface DemoTenant {
  organization: { name: string; slug: string };
  /** email -> role name in this organization */
  roles: Record<string, string>;
  /** Email of the user recorded as the jobs' creator. */
  createdBy: string;
  jobs: DemoJob[];
}

export const STANDARD_DEMO_ROLES: Record<string, string> = {
  "admin@demo.com": "ADMIN",
  "supervisor@demo.com": "MANAGER",
  "staff@demo.com": "STAFF",
  "staff2@demo.com": "STAFF",
};

export const STANDARD_DEMO_JOBS: DemoJob[] = [
  { title: "Deep clean: 3-bed apartment", customerName: "Harbor View Apartments", address: "12 Harbor View Rd, Unit 4B", day: 1, hour: 9, priceCents: 24000, assignee: "staff@demo.com", notes: "Key with the front desk." },
  { title: "Office carpet shampoo", customerName: "Northwind Dental", address: "88 Market St, Suite 200", day: 2, hour: 18, priceCents: 45000, assignee: "staff@demo.com", notes: null },
  { title: "Move-out clean", customerName: "J. Rivera", address: "501 Elm Ave", day: 3, hour: 10, priceCents: null, assignee: "staff2@demo.com", notes: "Price after walkthrough." },
  { title: "Window washing", customerName: "Bluebird Café", address: "7 Station Square", day: -1, hour: 7, priceCents: 12000, assignee: "staff@demo.com", notes: null, completed: true },
];

/**
 * Idempotent: creates missing demo users and organizations, (re)applies demo
 * memberships and roles, and seeds jobs only into organizations that have none.
 */
export async function seedDemo(
  store: DataStore,
  authz: AuthModel,
  tenancy: TenancyRuntime,
  plan: DemoTenant[],
  log: (msg: string) => void = console.log,
) {
  const ids: Record<string, string> = {};
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  for (const demo of DEMO_USERS) {
    const existing = await store.users.findByEmail(demo.email);
    if (existing) {
      ids[demo.email] = existing.id;
    } else {
      ids[demo.email] = (await store.users.create({ email: demo.email, name: demo.name, passwordHash, isActive: true })).id;
      log(`  + demo user ${demo.email}`);
    }
  }
  const idOf = (email: string) => {
    const id = ids[email];
    if (!id) throw new Error(`Demo plan refers to unknown demo user ${email}`);
    return id;
  };

  const at = (days: number, hour: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setHours(hour, 0, 0, 0);
    return d;
  };

  for (const tenant of plan) {
    const { scope, created } = await tenancy.ensureOrganization(tenant.organization);
    if (created) {
      await authz.initializeScope(scope);
      log(`  + organization ${tenant.organization.name}`);
    }
    for (const [email, role] of Object.entries(tenant.roles)) {
      await store.members.add(scope, idOf(email));
      await authz.setUserRoles(scope, idOf(email), [role]);
    }
    if (authz.seedDemo) {
      const members = Object.fromEntries(Object.keys(tenant.roles).map((email) => [email, idOf(email)]));
      for (const line of await authz.seedDemo(scope, members)) log(`  + ${line}`);
    }
    if ((await store.jobs.count(scope)) > 0) continue;
    for (const job of tenant.jobs) {
      const createdJob = await store.jobs.create(scope, {
        title: job.title,
        customerName: job.customerName,
        address: job.address,
        scheduledFor: at(job.day, job.hour),
        priceCents: job.priceCents,
        assigneeId: job.assignee ? idOf(job.assignee) : null,
        notes: job.notes,
        createdById: idOf(tenant.createdBy),
      });
      if (job.completed) {
        await store.jobs.update(scope, createdJob.id, { status: "COMPLETED", completedAt: at(job.day, job.hour + 2) });
      }
    }
    log(`  + ${tenant.jobs.length} demo jobs${tenancy.mode === "multi" ? ` in ${tenant.organization.name}` : ""}`);
  }
}
