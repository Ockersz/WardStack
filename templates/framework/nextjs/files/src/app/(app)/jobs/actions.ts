"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toFormState, type FormState } from "@/server/form-state";
import { currentActor } from "@/server/guard";
import { jobsService } from "@/server/services";
import { jobFormToInput } from "@/wardstack/jobs";

/*
 * Server actions are public HTTP endpoints. Each one loads the actor from the
 * session and calls the service, which checks permissions and field rules.
 */

export async function createJobAction(_prev: FormState, formData: FormData): Promise<FormState> {
  let id: string;
  try {
    const actor = await currentActor();
    id = (await jobsService.create(actor, jobFormToInput(formData))).id;
  } catch (error) {
    return toFormState(error, formData);
  }
  revalidatePath("/jobs");
  redirect(`/jobs/${id}`);
}

export async function updateJobAction(jobId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await currentActor();
    await jobsService.update(actor, jobId, jobFormToInput(formData));
  } catch (error) {
    return toFormState(error, formData);
  }
  revalidatePath("/jobs");
  revalidatePath(`/jobs/${jobId}`);
  return { success: "Changes saved." };
}

export async function completeJobAction(jobId: string, _prev: FormState): Promise<FormState> {
  try {
    await jobsService.complete(await currentActor(), jobId);
  } catch (error) {
    return toFormState(error);
  }
  revalidatePath("/jobs");
  revalidatePath(`/jobs/${jobId}`);
  return { success: "Job marked as completed." };
}

export async function approveJobAction(jobId: string, _prev: FormState): Promise<FormState> {
  try {
    await jobsService.approve(await currentActor(), jobId);
  } catch (error) {
    return toFormState(error);
  }
  revalidatePath("/jobs");
  revalidatePath(`/jobs/${jobId}`);
  return { success: "Job approved." };
}
