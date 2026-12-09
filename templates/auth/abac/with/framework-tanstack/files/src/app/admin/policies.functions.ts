import { createServerFn } from "@tanstack/react-start";
import { CONDITION_FIELDS, CONDITION_OPS, describeConditions, parseConditionValue, policyService } from "@/server/authz";
import { expectFormData, toFormState, type FormState } from "@/server/form-state";
import { currentActor, requirePermission } from "@/server/guard";
import { pageData } from "@/server/page";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/wardstack/errors";

/** Upper bound on condition rows read from the form (the service allows 10). */
const CONDITION_ROWS = 10;

/*
 * Server functions are public HTTP endpoints. Each one loads the actor from the
 * session and calls policyService, which checks roles:manage again and refuses
 * to change locked policies (403), even if a button is forged.
 */

/** Only what the Policy Manager displays; conditions are rendered to text on the server. */
export const loadPoliciesPage = createServerFn({ method: "GET" }).handler(() =>
  pageData(async () => {
    const { policies, permissions } = await policyService.list(await requirePermission("roles:manage"));
    return {
      policies: policies.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        effect: p.effect,
        actions: p.actions,
        conditions: describeConditions(p.conditions),
        isActive: p.isActive,
        locked: p.locked,
      })),
      permissions,
      fields: [...CONDITION_FIELDS],
      ops: [...CONDITION_OPS],
    };
  }),
);

/**
 * Form fields: name, description, effect, allActions ("on" = every permission)
 * or actions (one per ticked permission), and cond{i}Field / cond{i}Op / cond{i}Value.
 * Everything is validated (strictly) by policyService.
 */
export const createPolicyFn = createServerFn({ method: "POST" })
  .validator(expectFormData)
  .handler(async ({ data: formData }): Promise<FormState> => {
    try {
      const actor = await currentActor();
      const conditions = [];
      for (let i = 0; i < CONDITION_ROWS; i++) {
        const field = String(formData.get(`cond${i}Field`) ?? "");
        if (!field) continue;
        const op = String(formData.get(`cond${i}Op`) ?? "");
        conditions.push({ field, op, value: parseConditionValue(field, op, String(formData.get(`cond${i}Value`) ?? "")) });
      }
      const created = await policyService.create(actor, {
        name: formData.get("name"),
        description: formData.get("description"),
        effect: formData.get("effect"),
        actions: formData.get("allActions") === "on" ? "*" : formData.getAll("actions").map(String),
        conditions,
      });
      return { success: `Policy "${created.name}" created. It applies on each user's next request.` };
    } catch (error) {
      return toFormState(error, formData);
    }
  });

/** Row buttons: like the Next.js pages, a refused change goes to /forbidden or /login. */
async function rowAction(run: () => Promise<unknown>): Promise<FormState> {
  try {
    await run();
    return {};
  } catch (error) {
    if (error instanceof UnauthorizedError) return { redirectTo: "/login" };
    if (error instanceof ForbiddenError) return { redirectTo: "/forbidden" };
    // Already deleted (e.g. by another admin): the reloaded list shows it is gone.
    if (error instanceof NotFoundError) return {};
    return toFormState(error);
  }
}

export const setPolicyActiveFn = createServerFn({ method: "POST" })
  .validator(expectFormData)
  .handler(({ data: formData }) =>
    rowAction(async () => policyService.update(await currentActor(), String(formData.get("id")), { isActive: formData.get("isActive") === "true" })),
  );

export const deletePolicyFn = createServerFn({ method: "POST" })
  .validator(expectFormData)
  .handler(({ data: formData }) => rowAction(async () => policyService.remove(await currentActor(), String(formData.get("id")))));
