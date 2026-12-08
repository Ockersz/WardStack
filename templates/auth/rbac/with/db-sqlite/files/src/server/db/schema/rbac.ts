import { primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { tenantColumns, tenantKey } from "../tenant";
import { users } from "./identity";

const uuidPk = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

/** Role names are global; what each role may do is decided per organization (role_permissions). */
export const roles = sqliteTable(
  "roles",
  {
    id: uuidPk(),
    name: text("name").notNull(),
    description: text("description"),
  },
  (t) => [uniqueIndex("roles_name_unique").on(t.name)],
);

export const permissions = sqliteTable(
  "permissions",
  {
    id: uuidPk(),
    slug: text("slug").notNull(),
    description: text("description"),
  },
  (t) => [uniqueIndex("permissions_slug_unique").on(t.slug)],
);

/**
 * A user's roles. In multi-tenant projects tenantColumns() adds organization_id
 * and the key is (user_id, role_id, organization_id), so one person can hold
 * different roles in different organizations.
 */
export const userRoles = sqliteTable(
  "user_roles",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    roleId: text("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    ...tenantColumns(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.roleId, ...tenantKey(t)] })],
);

/** Role grants. Per organization in multi-tenant projects, so one organization's matrix never changes another's. */
export const rolePermissions = sqliteTable(
  "role_permissions",
  {
    roleId: text("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    permissionId: text("permission_id")
      .notNull()
      .references(() => permissions.id, { onDelete: "cascade" }),
    ...tenantColumns(),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.permissionId, ...tenantKey(t)] })],
);
