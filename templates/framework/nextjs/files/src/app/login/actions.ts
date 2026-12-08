"use server";

import { redirect } from "next/navigation";
import { clientKey } from "@/server/client-key";
import { endSession, startSession } from "@/server/guard";
import { toFormState, type FormState } from "@/server/form-state";
import { authService } from "@/server/services";
import { DEMO_PASSWORD, DEMO_USERS } from "@/wardstack/demo";
import { ForbiddenError } from "@/wardstack/errors";

/** Only same-site relative paths, so ?next= cannot redirect to another site. */
function safeNext(value: FormDataEntryValue | null): string {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : "/jobs";
}

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await authService.login(formData.get("email"), formData.get("password"), await clientKey());
    await startSession(actor);
  } catch (error) {
    return toFormState(error, formData);
  }
  redirect(safeNext(formData.get("next")));
}

/** Dev-only one-click login as a demo role. Refused outside development. */
export async function quickLoginAction(formData: FormData): Promise<void> {
  if (process.env.NODE_ENV !== "development") throw new ForbiddenError(undefined, "Quick login is only available in development.");
  const email = formData.get("email");
  if (!DEMO_USERS.some((u) => u.email === email)) throw new ForbiddenError(undefined, "Not a demo user.");
  const actor = await authService.login(email, DEMO_PASSWORD, await clientKey());
  await startSession(actor);
  redirect("/jobs");
}

export async function logoutAction(): Promise<void> {
  await endSession();
  redirect("/login");
}
