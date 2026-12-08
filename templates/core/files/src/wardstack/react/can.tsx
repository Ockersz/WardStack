"use client";

import type { ReactNode } from "react";
import type { PermissionSlug } from "../permissions";
import { useAuth } from "./auth-provider";

/**
 * Renders children only if the user holds `do`. UX only: always pair it with
 * a server-side check (`requirePermission` / the services) for the same slug.
 *
 *   <Can do="jobs:create"><LinkButton href="/jobs/new">New job</LinkButton></Can>
 */
export function Can({ do: slug, fallback = null, children }: { do: PermissionSlug; fallback?: ReactNode; children: ReactNode }) {
  const { capabilities } = useAuth();
  return <>{capabilities.has(slug) ? children : fallback}</>;
}
