import { createServerFn } from "@tanstack/react-start";
import { teamService } from "@/server/authz";
import { expectFormData, toFormState, type FormState } from "@/server/form-state";
import { currentActor, requirePermission } from "@/server/guard";
import { pageData } from "@/server/page";
import { jobsService } from "@/server/services";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/wardstack/errors";

/*
 * Server functions are public HTTP endpoints. Each one loads the actor from the
 * session and calls teamService, which checks roles:manage again, refuses changes
 * to the actor's own place in a team (403) and only shares jobs the actor can see.
 */

export const loadTeamsPage = createServerFn({ method: "GET" }).handler(() =>
  pageData(async () => {
    const actor = await requirePermission("roles:manage");
    const [teams, people] = await Promise.all([teamService.list(actor), teamService.people(actor)]);
    const nameOf = new Map(people.map((p) => [p.id, p.name]));
    const names = (ids: string[]) => ids.map((id) => nameOf.get(id) ?? "Former member");
    return {
      teams: teams.map((t) => ({ id: t.id, name: t.name, leads: names(t.leads), members: names(t.members), sharedJobs: t.sharedJobIds.length })),
    };
  }),
);

/** Only jobs this actor can see are offered for sharing, or shown by title. */
export const loadTeamPage = createServerFn({ method: "GET" })
  .validator((id: string) => String(id))
  .handler(({ data: id }) =>
    pageData(async () => {
      const actor = await requirePermission("roles:manage");
      const team = await teamService.get(actor, id);
      const [people, jobs] = await Promise.all([teamService.people(actor), jobsService.list(actor)]);
      const titleOf = new Map(jobs.map((j) => [j.id, j.title]));
      return {
        team: { id: team.id, name: team.name, leads: team.leads, members: team.members },
        sharedJobs: team.sharedJobIds.map((jobId) => ({ id: jobId, title: titleOf.get(jobId) ?? "A job you cannot see" })),
        shareable: jobs.filter((j) => !team.sharedJobIds.includes(j.id)).map((j) => ({ id: j.id, title: j.title })),
        people,
        selfId: actor.userId,
        inTeam: team.leads.includes(actor.userId) || team.members.includes(actor.userId),
      };
    }),
  );

export const createTeamFn = createServerFn({ method: "POST" })
  .validator(expectFormData)
  .handler(async ({ data: formData }): Promise<FormState> => {
    try {
      const team = await teamService.create(await currentActor(), { name: formData.get("name") });
      return { success: `Team "${team.name}" created.` };
    } catch (error) {
      return toFormState(error, formData);
    }
  });

/** The forms send the team id as `$teamId`. */
const teamIdOf = (formData: FormData) => String(formData.get("$teamId") ?? "");

export const renameTeamFn = createServerFn({ method: "POST" })
  .validator(expectFormData)
  .handler(async ({ data: formData }): Promise<FormState> => {
    try {
      await teamService.rename(await currentActor(), teamIdOf(formData), { name: formData.get("name") });
      return { success: "Team renamed." };
    } catch (error) {
      return toFormState(error, formData);
    }
  });

/** Fields: leads and members, one value per ticked user id. */
export const setTeamPeopleFn = createServerFn({ method: "POST" })
  .validator(expectFormData)
  .handler(async ({ data: formData }): Promise<FormState> => {
    try {
      await teamService.setPeople(await currentActor(), teamIdOf(formData), {
        leads: formData.getAll("leads").map(String),
        members: formData.getAll("members").map(String),
      });
      return { success: "People saved. Changes apply on each user's next request." };
    } catch (error) {
      return toFormState(error, formData);
    }
  });

export const shareJobFn = createServerFn({ method: "POST" })
  .validator(expectFormData)
  .handler(async ({ data: formData }): Promise<FormState> => {
    try {
      await teamService.shareJob(await currentActor(), teamIdOf(formData), String(formData.get("jobId") ?? ""));
      return { success: "Job shared with the team." };
    } catch (error) {
      return toFormState(error, formData);
    }
  });

/** Row buttons: like the Next.js pages, a refused change goes to /forbidden or /login. */
async function rowAction(run: () => Promise<unknown>, done: FormState = {}): Promise<FormState> {
  try {
    await run();
    return done;
  } catch (error) {
    if (error instanceof UnauthorizedError) return { redirectTo: "/login" };
    if (error instanceof ForbiddenError) return { redirectTo: "/forbidden" };
    if (error instanceof NotFoundError) return { redirectTo: "/admin/teams" };
    return toFormState(error);
  }
}

export const unshareJobFn = createServerFn({ method: "POST" })
  .validator(expectFormData)
  .handler(({ data: formData }) =>
    rowAction(async () => teamService.unshareJob(await currentActor(), teamIdOf(formData), String(formData.get("jobId") ?? ""))),
  );

export const deleteTeamFn = createServerFn({ method: "POST" })
  .validator(expectFormData)
  .handler(({ data: formData }) =>
    rowAction(async () => teamService.remove(await currentActor(), teamIdOf(formData)), { redirectTo: "/admin/teams" }),
  );
