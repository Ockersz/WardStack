import { createServerFn } from "@tanstack/react-start";
import { expectFormData, toFormState, type FormState } from "@/server/form-state";
import { currentActor, requirePermission } from "@/server/guard";
import { pageData } from "@/server/page";
import { jobsService } from "@/server/services";
import { jobFormToInput } from "@/wardstack/jobs";
import { can } from "@/wardstack/permissions";

/*
 * Server functions are public HTTP endpoints. Each one loads the actor from the
 * session and calls the service, which checks permissions and field rules.
 * Page loaders also check the page's permission first (redirect to /forbidden).
 */

export const loadJobsPage = createServerFn({ method: "GET" }).handler(() =>
  pageData(async () => {
    const actor = await requirePermission("jobs:view");
    const [jobs, people] = await Promise.all([jobsService.list(actor), jobsService.assignableUsers(actor)]);
    return { jobs, people, canCreate: can(actor, "jobs:create"), viewAll: can(actor, "jobs:view_all") };
  }),
);

export const loadNewJobPage = createServerFn({ method: "GET" }).handler(() =>
  pageData(async () => {
    const actor = await requirePermission("jobs:create");
    return { people: await jobsService.assignableUsers(actor) };
  }),
);

export const loadJobPage = createServerFn({ method: "GET" })
  .validator((id: string) => String(id))
  .handler(({ data: id }) =>
    pageData(async () => {
      const actor = await requirePermission("jobs:view");
      const job = await jobsService.get(actor, id);
      return { job, people: await jobsService.assignableUsers(actor) };
    }),
  );

export const createJobFn = createServerFn({ method: "POST" })
  .validator(expectFormData)
  .handler(async ({ data: formData }): Promise<FormState> => {
    try {
      const job = await jobsService.create(await currentActor(), jobFormToInput(formData));
      return { redirectTo: `/jobs/${job.id}` };
    } catch (error) {
      return toFormState(error, formData);
    }
  });

/** The form sends the job id as `$jobId`; the service checks it belongs to the actor's organization. */
export const updateJobFn = createServerFn({ method: "POST" })
  .validator(expectFormData)
  .handler(async ({ data: formData }): Promise<FormState> => {
    try {
      await jobsService.update(await currentActor(), String(formData.get("$jobId")), jobFormToInput(formData));
    } catch (error) {
      return toFormState(error, formData);
    }
    return { success: "Changes saved." };
  });

export const completeJobFn = createServerFn({ method: "POST" })
  .validator(expectFormData)
  .handler(async ({ data: formData }): Promise<FormState> => {
    try {
      await jobsService.complete(await currentActor(), String(formData.get("$jobId")));
    } catch (error) {
      return toFormState(error);
    }
    return { success: "Job marked as completed." };
  });

export const approveJobFn = createServerFn({ method: "POST" })
  .validator(expectFormData)
  .handler(async ({ data: formData }): Promise<FormState> => {
    try {
      await jobsService.approve(await currentActor(), String(formData.get("$jobId")));
    } catch (error) {
      return toFormState(error);
    }
    return { success: "Job approved." };
  });
