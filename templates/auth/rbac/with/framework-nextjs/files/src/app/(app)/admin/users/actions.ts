"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toFormState, type FormState } from "@/server/form-state";
import { currentActor, startSession } from "@/server/guard";
import { authService, usersService } from "@/server/services";

export async function createUserAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await currentActor();
    await usersService.create(actor, {
      email: formData.get("email"),
      name: formData.get("name"),
      password: formData.get("password"),
      roles: formData.getAll("roles").map(String),
    });
  } catch (error) {
    return toFormState(error, formData);
  }
  revalidatePath("/admin/users");
  redirect("/admin/users");
}

export async function updateUserAction(userId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await currentActor();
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
    await usersService.update(actor, userId, input);
    // A new password revokes every session of that user. If it was your own,
    // keep THIS browser signed in with a fresh cookie (other sessions stay revoked).
    if (input.password && userId === actor.userId) {
      const fresh = await authService.buildActor(actor.userId, actor.organizationId);
      if (fresh) await startSession(fresh);
    }
  } catch (error) {
    return toFormState(error, formData);
  }
  revalidatePath("/admin/users");
  revalidatePath(`/admin/users/${userId}`);
  return { success: "User saved." };
}
