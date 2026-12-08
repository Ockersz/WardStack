import { STANDARD_DEMO_JOBS, STANDARD_DEMO_ROLES, type DemoTenant } from "@/wardstack/demo";

/** Single organization: one tenant (its name is not stored). */
export const demoPlan: DemoTenant[] = [
  {
    organization: { name: "Main", slug: "main" },
    roles: STANDARD_DEMO_ROLES,
    createdBy: "supervisor@demo.com",
    jobs: STANDARD_DEMO_JOBS,
  },
];
