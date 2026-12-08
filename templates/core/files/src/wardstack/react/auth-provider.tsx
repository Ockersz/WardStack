"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { PermissionSlug } from "../permissions";

/**
 * Client-side mirror of the user's capabilities, for UX only (hide menu items,
 * disable fields). It is NOT a security check: every action is enforced again
 * on the server by the services and `requirePermission`.
 */
export interface ClientUser {
  id: string;
  email: string;
  name: string;
  roles: string[];
}

interface AuthContextValue {
  user: ClientUser | null;
  capabilities: ReadonlySet<PermissionSlug>;
}

const AuthContext = createContext<AuthContextValue>({ user: null, capabilities: new Set() });

export function AuthProvider({
  user,
  capabilities,
  children,
}: {
  user: ClientUser | null;
  capabilities: PermissionSlug[];
  children: ReactNode;
}) {
  const value = useMemo(() => ({ user, capabilities: new Set(capabilities) }), [user, capabilities]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}

export function useCan(slug: PermissionSlug): boolean {
  return useContext(AuthContext).capabilities.has(slug);
}
