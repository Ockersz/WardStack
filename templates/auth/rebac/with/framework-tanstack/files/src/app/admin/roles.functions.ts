import { createServerFn } from "@tanstack/react-start";
import { roleMatrix } from "@/server/authz";
import { expectFormData, toFormState, type FormState } from "@/server/form-state";
import { currentActor, requirePermission } from "@/server/guard";
import { pageData } from "@/server/page";

export const loadRolesPage = createServerFn({ method: "GET" }).handler(() =>
  pageData(async () => roleMatrix.get(await requirePermission("roles:manage"))),
);

/** Form fields: `role` = each editable role; `grant` = "ROLE::resource:action" for each ticked box. */
export const saveMatrixFn = createServerFn({ method: "POST" })
  .validator(expectFormData)
  .handler(async ({ data: formData }): Promise<FormState> => {
    try {
      const actor = await currentActor();
      const grants: Record<string, string[]> = {};
      for (const role of formData.getAll("role").map(String)) grants[role] = [];
      for (const entry of formData.getAll("grant").map(String)) {
        const sep = entry.indexOf("::");
        const role = entry.slice(0, sep);
        if (sep > 0 && grants[role]) grants[role].push(entry.slice(sep + 2));
      }
      await roleMatrix.save(actor, grants);
    } catch (error) {
      return toFormState(error);
    }
    return { success: "Permissions saved. They apply on each user's next request." };
  });
