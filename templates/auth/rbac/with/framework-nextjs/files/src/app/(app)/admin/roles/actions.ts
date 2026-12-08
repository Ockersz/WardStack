"use server";

import { revalidatePath } from "next/cache";
import { roleMatrix } from "@/server/authz";
import { toFormState, type FormState } from "@/server/form-state";
import { currentActor } from "@/server/guard";

/** Form fields: `role` = each editable role; `grant` = "ROLE::resource:action" for each ticked box. */
export async function saveMatrixAction(_prev: FormState, formData: FormData): Promise<FormState> {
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
  revalidatePath("/admin/roles");
  return { success: "Permissions saved. They apply on each user's next request." };
}
