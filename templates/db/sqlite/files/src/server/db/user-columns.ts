import { users } from "./schema/identity";

/** Every user column except the password hash. */
export const publicUserColumns = {
  id: users.id,
  email: users.email,
  name: users.name,
  isActive: users.isActive,
  tokenVersion: users.tokenVersion,
  createdAt: users.createdAt,
};
