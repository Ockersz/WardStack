import { createServerFn } from "@tanstack/react-start";
import { %%ONE_CAMEL%%FormSpec } from "@/resources/%%RES%%/definition";
import { expectFormData, toFormState, type FormState } from "@/server/form-state";
import { currentActor, requirePermission } from "@/server/guard";
import { pageData } from "@/server/page";
import { %%RES_CAMEL%%Service } from "@/server/resources";
import { can } from "@/wardstack/permissions";
import { formToInput } from "@/wardstack/resource-kit";

/*
 * Server functions are public HTTP endpoints. Each one loads the actor from the
 * session and calls the service, which checks permissions and field rules.
 * Page loaders also check the page's permission first (redirect to /forbidden),
 * and return only what the actor may see: every route component ships to the browser.
 */

export const load%%RES_PASCAL%%Page = createServerFn({ method: "GET" }).handler(() =>
  pageData(async () => {
    const actor = await requirePermission("%%RES%%:view");
// %%IF ASSIGNEE%%
    const [records, people] = await Promise.all([%%RES_CAMEL%%Service.list(actor), %%RES_CAMEL%%Service.assignableUsers(actor)]);
    return { records, people, canCreate: can(actor, "%%RES%%:create"), viewAll: can(actor, "%%RES%%:view_all") };
// %%END%%
// %%IF !ASSIGNEE%%
    return { records: await %%RES_CAMEL%%Service.list(actor), canCreate: can(actor, "%%RES%%:create") };
// %%END%%
  }),
);

export const loadNew%%ONE_PASCAL%%Page = createServerFn({ method: "GET" }).handler(() =>
  pageData(async () => {
// %%IF ASSIGNEE%%
    const actor = await requirePermission("%%RES%%:create");
    return { people: await %%RES_CAMEL%%Service.assignableUsers(actor) };
// %%END%%
// %%IF !ASSIGNEE%%
    await requirePermission("%%RES%%:create");
    return {};
// %%END%%
  }),
);

export const load%%ONE_PASCAL%%Page = createServerFn({ method: "GET" })
  .validator((id: string) => String(id))
  .handler(({ data: id }) =>
    pageData(async () => {
      const actor = await requirePermission("%%RES%%:view");
      const record = await %%RES_CAMEL%%Service.get(actor, id);
// %%IF ASSIGNEE%%
      return { record, people: await %%RES_CAMEL%%Service.assignableUsers(actor) };
// %%END%%
// %%IF !ASSIGNEE%%
      return { record };
// %%END%%
    }),
  );

export const create%%ONE_PASCAL%%Fn = createServerFn({ method: "POST" })
  .validator(expectFormData)
  .handler(async ({ data: formData }): Promise<FormState> => {
    try {
      const record = await %%RES_CAMEL%%Service.create(await currentActor(), formToInput(formData, %%ONE_CAMEL%%FormSpec));
      return { redirectTo: `/%%RES%%/${record.id}` };
    } catch (error) {
      return toFormState(error, formData);
    }
  });

/** The form sends the record id as `$id`; the service checks the actor may see it (404 if not). */
export const update%%ONE_PASCAL%%Fn = createServerFn({ method: "POST" })
  .validator(expectFormData)
  .handler(async ({ data: formData }): Promise<FormState> => {
    try {
      await %%RES_CAMEL%%Service.update(await currentActor(), String(formData.get("$id")), formToInput(formData, %%ONE_CAMEL%%FormSpec));
    } catch (error) {
      return toFormState(error, formData);
    }
    return { success: "Changes saved." };
  });

export const delete%%ONE_PASCAL%%Fn = createServerFn({ method: "POST" })
  .validator(expectFormData)
  .handler(async ({ data: formData }): Promise<FormState> => {
    try {
      await %%RES_CAMEL%%Service.delete(await currentActor(), String(formData.get("$id")));
    } catch (error) {
      return toFormState(error);
    }
    return { redirectTo: "/%%RES%%" };
  });
