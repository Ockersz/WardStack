import { createRouter } from "@tanstack/react-router";
import { NotFoundPage } from "./app/not-found";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  return createRouter({
    routeTree,
    scrollRestoration: true,
    // Page data is per user and changes often: never reuse another visit's cached data.
    defaultGcTime: 0,
    defaultPreloadStaleTime: 0,
    defaultNotFoundComponent: NotFoundPage,
  });
}
