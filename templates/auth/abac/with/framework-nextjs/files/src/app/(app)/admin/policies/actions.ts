"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { parseConditionValue, policyService } from "@/server/authz";
import { toFormState, type FormState } from "@/server/form-state";
import { currentActor } from "@/server/guard";
import { ForbiddenError, NotFoundError } from "@/wardstack/errors";

/** Upper bound on condition rows read from the form (the service allows 10). A "use server" file may only export async functions. */
const CONDITION_ROWS = 10;

/**
 * Form fields: name, description, effect, allActions ("on" = every permission)
 * or actions (one per ticked permission), and cond{i}Field / cond{i}Op / cond{i}Value.
 * Everything is validated (strictly) by policyService.
 */
export async function createPolicyAction(_prev: FormState, formData: FormData): Promise<FormState> {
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
    revalidatePath("/admin/policies");
    return { success: `Policy "${created.name}" created. It applies on each user's next request.` };
  } catch (error) {
    return toFormState(error, formData);
  }
}

/** Locked policies are rejected by the service (403), even if the button is forged. */
async function guarded(run: () => Promise<unknown>) {
  try {
    await run();
  } catch (error) {
    if (error instanceof ForbiddenError) redirect("/forbidden");
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
  revalidatePath("/admin/policies");
}

export async function setPolicyActiveAction(formData: FormData): Promise<void> {
  const actor = await currentActor();
  await guarded(() => policyService.update(actor, String(formData.get("id")), { isActive: formData.get("isActive") === "true" }));
}

export async function deletePolicyAction(formData: FormData): Promise<void> {
  const actor = await currentActor();
  await guarded(() => policyService.remove(actor, String(formData.get("id"))));
}
