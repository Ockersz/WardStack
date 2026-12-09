import { redirect } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { clientKey } from "@/server/client-key";
import { expectFormData, safeNext, toFormState, type FormState } from "@/server/form-state";
import { endSession, getActor, startSession } from "@/server/guard";
import { authService } from "@/server/services";
import { DEMO_PASSWORD, DEMO_USERS } from "@/wardstack/demo";
import { ForbiddenError } from "@/wardstack/errors";

/*
 * Server functions are public HTTP endpoints. Each one loads the actor from the
 * session and calls a service, which checks permissions.
 */

/** Signed-in users go straight to their jobs. The demo logins are sent only in development. */
export const loadLoginPage = createServerFn({ method: "GET" }).handler(async () => {
  if (await getActor()) throw redirect({ to: "/jobs" });
  const isDev = process.env.NODE_ENV === "development";
  return {
    quickLogin: isDev ? { password: DEMO_PASSWORD, users: DEMO_USERS.map(({ email, label }) => ({ email, label })) } : null,
  };
});

export const loginFn = createServerFn({ method: "POST" })
  .validator(expectFormData)
  .handler(async ({ data: formData }): Promise<FormState> => {
    try {
      const actor = await authService.login(formData.get("email"), formData.get("password"), await clientKey());
      await startSession(actor);
    } catch (error) {
      return toFormState(error, formData);
    }
    return { redirectTo: safeNext(formData.get("next")) };
  });

/** Dev-only one-click login as a demo role. Refused outside development, whatever the client shows. */
export const quickLoginFn = createServerFn({ method: "POST" })
  .validator(expectFormData)
  .handler(async ({ data: formData }): Promise<FormState> => {
    try {
      if (process.env.NODE_ENV !== "development") throw new ForbiddenError(undefined, "Quick login is only available in development.");
      const email = formData.get("email");
      if (!DEMO_USERS.some((u) => u.email === email)) throw new ForbiddenError(undefined, "Not a demo user.");
      const actor = await authService.login(email, DEMO_PASSWORD, await clientKey());
      await startSession(actor);
    } catch (error) {
      return toFormState(error);
    }
    return { redirectTo: "/jobs" };
  });

export const logoutFn = createServerFn({ method: "POST" }).handler(async (): Promise<FormState> => {
  await endSession();
  return { redirectTo: "/login" };
});
