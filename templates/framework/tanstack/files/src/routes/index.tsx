import { createFileRoute, redirect } from "@tanstack/react-router";

/** "/" -> the jobs list (the signed-in layout sends anonymous visitors to /login). */
export const Route = createFileRoute("/")({
  beforeLoad: () => {
    throw redirect({ to: "/jobs" });
  },
});
