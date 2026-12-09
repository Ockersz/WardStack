import { useRouter } from "@tanstack/react-router";
import { useActionState, type AnchorHTMLAttributes } from "react";
import type { FormState } from "@/server/form-state";

/**
 * Navigates once the target page's data is loaded. TanStack Router changes the
 * URL first and loads afterwards; preloading first means the address bar and
 * the page change together, and never show one user's page at another's URL.
 */
export function useGo() {
  const router = useRouter();
  return async (href: string) => {
    // preloadRoute resolves `href` like navigate does (buildLocation); its type only lists `to`.
    await router.preloadRoute({ href } as unknown as Parameters<typeof router.preloadRoute>[0]);
    await router.navigate({ href });
  };
}

type AppLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & { href: string };

/**
 * The `LinkComponent` handed to @/ui (LinkButton, TextLink, AppShell): a real
 * <a href> that navigates client-side once hydrated. Before hydration, and with
 * a modifier key, it is an ordinary link. Styling props pass straight through.
 */
export function AppLink({ href, onClick, ...rest }: AppLinkProps) {
  const go = useGo();
  return (
    <a
      {...rest}
      href={href}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        void go(href);
      }}
    />
  );
}

/**
 * useActionState for a form server function. After a successful submit it
 * reloads the current page's data, or goes to `redirectTo`. Errors stay on the
 * form (with what the user typed in `values`).
 */
export function useFormAction(action: (formData: FormData) => Promise<FormState>) {
  const router = useRouter();
  const go = useGo();
  return useActionState<FormState, FormData>(async (_prev, formData) => {
    const state = await action(formData);
    if (state.redirectTo) await go(state.redirectTo);
    // sync: wait for the reloaded data, so the page shows the change before the success message.
    else if (!state.error) await router.invalidate({ sync: true });
    return state;
  }, {});
}
