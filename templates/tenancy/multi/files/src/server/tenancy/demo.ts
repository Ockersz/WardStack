import { STANDARD_DEMO_JOBS, STANDARD_DEMO_ROLES, type DemoTenant } from "@/wardstack/demo";

/**
 * Two isolated branches. admin@demo.com is ADMIN in North and STAFF in South,
 * so switching branches visibly changes both permissions and visible jobs.
 */
export const demoPlan: DemoTenant[] = [
  {
    organization: { name: "North Branch", slug: "north" },
    roles: STANDARD_DEMO_ROLES,
    createdBy: "supervisor@demo.com",
    jobs: STANDARD_DEMO_JOBS,
  },
  {
    organization: { name: "South Branch", slug: "south" },
    roles: { "admin@demo.com": "STAFF", "supervisor@demo.com": "MANAGER" },
    createdBy: "supervisor@demo.com",
    jobs: [
      { title: "South: kitchen deep clean", customerName: "Seaside Bistro", address: "3 Pier Road", day: 1, hour: 8, priceCents: 30000, assignee: "admin@demo.com", notes: null },
      { title: "South: gutter clearing", customerName: "M. Okafor", address: "19 Cliff Lane", day: 4, hour: 13, priceCents: 9000, assignee: "supervisor@demo.com", notes: "Bring the long ladder." },
    ],
  },
];
