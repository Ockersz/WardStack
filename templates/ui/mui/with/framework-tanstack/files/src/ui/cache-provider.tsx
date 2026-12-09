import createCache, { type EmotionCache } from "@emotion/cache";
import { CacheProvider } from "@emotion/react";
import { useState, type ReactNode } from "react";

/**
 * TanStack Start glue for MUI (Emotion). Every framework pair of the MUI
 * adapter provides this file with the same export; src/ui/ itself never
 * imports a framework.
 *
 * Server: a NEW cache for every request. Emotion then streams each component's
 * styles as a <style data-emotion="mui ..."> tag right before its HTML, so the
 * page arrives styled (no flash). A cache shared between requests would skip
 * styles it had already sent to an earlier visitor.
 *
 * Browser: ONE cache, created when this module loads, before React hydrates.
 * Creating it moves those streamed <style> tags into <head>, so the DOM React
 * hydrates matches what it renders (no hydration mismatch), and keeps them as
 * the already-inserted styles.
 */
const browserCache: EmotionCache | undefined = typeof document === "undefined" ? undefined : createCache({ key: "mui" });

export function UiCacheProvider({ children }: { children: ReactNode }) {
  const [cache] = useState(() => browserCache ?? createCache({ key: "mui" }));
  return <CacheProvider value={cache}>{children}</CacheProvider>;
}
