"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { teamService } from "@/server/authz";
import { toFormState, type FormState } from "@/server/form-state";
import { currentActor } from "@/server/guard";
import { ForbiddenError, NotFoundError } from "@/wardstack/errors";

/*
 * Every action loads the actor from the session and calls teamService, which
 * checks roles:manage again, refuses changes to the actor's own place in a team
 * (403) and only shares jobs the actor can see (404).
 */

export async function createTeamAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const team = await teamService.create(await currentActor(), { name: formData.get("name") });
    revalidatePath("/admin/teams");
    return { success: `Team "${team.name}" created.` };
  } catch (error) {
    return toFormState(error, formData);
  }
}

export async function renameTeamAction(teamId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  try {
    await teamService.rename(await currentActor(), teamId, { name: formData.get("name") });
    revalidatePath("/admin/teams", "layout");
    return { success: "Team renamed." };
  } catch (error) {
    return toFormState(error, formData);
  }
}

/** Fields: leads and members, one value per ticked user id. */
export async function setTeamPeopleAction(teamId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  try {
    await teamService.setPeople(await currentActor(), teamId, {
      leads: formData.getAll("leads").map(String),
      members: formData.getAll("members").map(String),
    });
    revalidatePath("/admin/teams", "layout");
    return { success: "People saved. Changes apply on each user's next request." };
  } catch (error) {
    return toFormState(error, formData);
  }
}

export async function shareJobAction(teamId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  try {
    await teamService.shareJob(await currentActor(), teamId, String(formData.get("jobId") ?? ""));
    revalidatePath("/admin/teams", "layout");
    return { success: "Job shared with the team." };
  } catch (error) {
    return toFormState(error, formData);
  }
}

/** Row buttons: a refused change goes to /forbidden, a missing team to the 404 page. */
async function guarded(run: () => Promise<unknown>) {
  try {
    await run();
  } catch (error) {
    if (error instanceof ForbiddenError) redirect("/forbidden");
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
}

export async function unshareJobAction(formData: FormData): Promise<void> {
  const actor = await currentActor();
  await guarded(() => teamService.unshareJob(actor, String(formData.get("teamId")), String(formData.get("jobId"))));
  revalidatePath("/admin/teams", "layout");
}

export async function deleteTeamAction(formData: FormData): Promise<void> {
  const actor = await currentActor();
  await guarded(() => teamService.remove(actor, String(formData.get("teamId"))));
  revalidatePath("/admin/teams", "layout");
  redirect("/admin/teams");
}
