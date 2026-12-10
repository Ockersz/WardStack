import { createServerFn } from "@tanstack/react-start";
import { getCookie } from "@tanstack/react-start/server";
import { COLOR_MODE_COOKIE, parseColorMode } from "@/wardstack/color-mode";

/**
 * The visitor's light/dark choice, read on the server for the root route, so
 * <html data-theme> is in the server-rendered HTML. A UX preference, not a
 * permission: allow-listed by parseColorMode, nothing else to check.
 */
export const loadColorMode = createServerFn({ method: "GET" }).handler(async () => parseColorMode(getCookie(COLOR_MODE_COOKIE)));
