import { isRedirect, redirect, useRouter } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { clientKey } from "@/server/client-key";
import { expectFormData } from "@/server/form-state";
import { currentActor, startSession } from "@/server/guard";
import { authService } from "@/server/services";
import { isWardstackError, UnauthorizedError } from "@/wardstack/errors";
import type { OrganizationSwitcherProps } from "@/wardstack/ui-contract";
import { useGo } from "./navigation";

/**
 * Switches the active organization. Membership is verified on the server by
 * the auth service; on success a NEW session cookie carries the new org claim.
 * Answers with a 303 redirect, so it also works as a plain HTML form post.
 */
export const switchOrganizationFn = createServerFn({ method: "POST" })
  .validator(expectFormData)
  .handler(async ({ data: formData }) => {
    try {
      const actor = await currentActor();
      const next = await authService.switchOrganization(actor, formData.get("organizationId"), await clientKey());
      await startSession(next);
    } catch (error) {
      if (error instanceof UnauthorizedError) throw redirect({ href: "/login", statusCode: 303 });
      if (isWardstackError(error)) throw redirect({ href: "/forbidden", statusCode: 303 });
      throw error;
    }
    throw redirect({ href: "/jobs", statusCode: 303 });
  });

/**
 * The switcher form's action: calls the server function, reloads every page's
 * data (new organization, new permissions) and goes to the jobs list.
 */
export function useOrganizationSwitch(): OrganizationSwitcherProps["action"] {
  const router = useRouter();
  const go = useGo();
  return async (formData: FormData) => {
    let href = "/jobs";
    try {
      await switchOrganizationFn({ data: formData });
    } catch (error) {
      if (!isRedirect(error)) throw error;
      href = error.options.href ?? href;
    }
    await router.invalidate({ sync: true });
    await go(href);
  };
}
