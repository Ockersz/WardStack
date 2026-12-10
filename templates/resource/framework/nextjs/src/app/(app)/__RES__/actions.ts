"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { %%ONE_CAMEL%%FormSpec } from "@/resources/%%RES%%/definition";
import { toFormState, type FormState } from "@/server/form-state";
import { currentActor } from "@/server/guard";
import { %%RES_CAMEL%%Service } from "@/server/resources";
import { formToInput } from "@/wardstack/resource-kit";

/*
 * Server actions are public HTTP endpoints. Each one loads the actor from the
 * session and calls the service, which checks permissions and field rules.
 */

export async function create%%ONE_PASCAL%%Action(_prev: FormState, formData: FormData): Promise<FormState> {
  let id: string;
  try {
    const actor = await currentActor();
    id = (await %%RES_CAMEL%%Service.create(actor, formToInput(formData, %%ONE_CAMEL%%FormSpec))).id;
  } catch (error) {
    return toFormState(error, formData);
  }
  revalidatePath("/%%RES%%");
  redirect(`/%%RES%%/${id}`);
}

export async function update%%ONE_PASCAL%%Action(id: string, _prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await currentActor();
    await %%RES_CAMEL%%Service.update(actor, id, formToInput(formData, %%ONE_CAMEL%%FormSpec));
  } catch (error) {
    return toFormState(error, formData);
  }
  revalidatePath("/%%RES%%");
  revalidatePath(`/%%RES%%/${id}`);
  return { success: "Changes saved." };
}

export async function delete%%ONE_PASCAL%%Action(id: string, _prev: FormState): Promise<FormState> {
  try {
    await %%RES_CAMEL%%Service.delete(await currentActor(), id);
  } catch (error) {
    return toFormState(error);
  }
  revalidatePath("/%%RES%%");
  redirect("/%%RES%%");
}
