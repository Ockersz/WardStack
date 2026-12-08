"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { clientKey } from "@/server/client-key";
import { currentActor, startSession } from "@/server/guard";
import { authService } from "@/server/services";
import { isWardstackError } from "@/wardstack/errors";

/**
 * Switches the active organization. Membership is verified on the server by
 * the auth service; on success a NEW session cookie carries the new org claim.
 */
export async function switchOrganizationAction(formData: FormData): Promise<void> {
  const actor = await currentActor();
  try {
    const next = await authService.switchOrganization(actor, formData.get("organizationId"), await clientKey());
    await startSession(next);
  } catch (error) {
    if (isWardstackError(error)) redirect("/forbidden");
    throw error;
  }
  revalidatePath("/", "layout");
  redirect("/jobs");
}
