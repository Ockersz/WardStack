import { createServerFn } from "@tanstack/react-start";
import { ABAC_DEPARTMENTS, authz, CLEARANCE_LEVELS, parseSubjectInput, subjectAttributes } from "@/server/authz";
import { expectFormData, toFormState, type FormState } from "@/server/form-state";
import { currentActor, requirePermission, startSession } from "@/server/guard";
import { pageData } from "@/server/page";
import { authService, usersService } from "@/server/services";
import { can } from "@/wardstack/permissions";

/*
 * Server functions are public HTTP endpoints. Each one loads the actor from the
 * session and calls the services, which check users:view / users:manage again.
 */

export const loadUsersPage = createServerFn({ method: "GET" }).handler(() =>
  pageData(async () => {
    const actor = await requirePermission("users:view");
    return { users: await usersService.list(actor), canManage: can(actor, "users:manage") };
  }),
);

export const loadNewUserPage = createServerFn({ method: "GET" }).handler(() =>
  pageData(async () => {
    await requirePermission("users:manage");
    return { roles: await authz.listRoles() };
  }),
);

/** The user, their ABAC attributes in the active organization, and the choices the form offers. */
export const loadUserPage = createServerFn({ method: "GET" })
  .validator((id: string) => String(id))
  .handler(({ data: id }) =>
    pageData(async () => {
      const actor = await requirePermission("users:manage");
      const user = await usersService.get(actor, id);
      const [roles, attributes] = await Promise.all([authz.listRoles(), subjectAttributes.get(actor, id)]);
      return {
        user,
        roles,
        attributes: { ...attributes, departments: [...ABAC_DEPARTMENTS], clearanceLevels: [...CLEARANCE_LEVELS] },
        isSelf: user.id === actor.userId,
      };
    }),
  );

export const createUserFn = createServerFn({ method: "POST" })
  .validator(expectFormData)
  .handler(async ({ data: formData }): Promise<FormState> => {
    try {
      await usersService.create(await currentActor(), {
        email: formData.get("email"),
        name: formData.get("name"),
        password: formData.get("password"),
        roles: formData.getAll("roles").map(String),
      });
    } catch (error) {
      return toFormState(error, formData);
    }
    return { redirectTo: "/admin/users" };
  });

/** The form sends the user id as `$userId`. */
export const updateUserFn = createServerFn({ method: "POST" })
  .validator(expectFormData)
  .handler(async ({ data: formData }): Promise<FormState> => {
    try {
      const actor = await currentActor();
      const userId = String(formData.get("$userId"));
      const input: Record<string, unknown> = {};
      // The profile fieldset is disabled for people who belong to other organizations too.
      if (formData.has("name")) input.name = formData.get("name");
      // The access fieldset is disabled when editing yourself; disabled inputs are not submitted.
      if (formData.has("accessFields")) {
        input.roles = formData.getAll("roles").map(String);
        input.isActive = formData.get("isActive") === "on";
      }
      const password = formData.get("password");
      if (typeof password === "string" && password !== "") input.password = password;
      // ABAC attributes: validated BEFORE anything is saved, so a bad value changes nothing.
      // The attributes fieldset is disabled when editing yourself (no self-escalation);
      // subjectAttributes.update refuses it on the server too (403).
      const attributes = formData.has("attributeFields")
        ? parseSubjectInput({ department: formData.get("department"), clearanceLevel: Number(formData.get("clearanceLevel")) })
        : undefined;
      await usersService.update(actor, userId, input);
      if (attributes) await subjectAttributes.update(actor, userId, attributes);
      // A new password revokes every session of that user. If it was your own,
      // keep THIS browser signed in with a fresh cookie (other sessions stay revoked).
      if (input.password && userId === actor.userId) {
        const fresh = await authService.buildActor(actor.userId, actor.organizationId);
        if (fresh) await startSession(fresh);
      }
    } catch (error) {
      return toFormState(error, formData);
    }
    return { success: "User saved." };
  });
