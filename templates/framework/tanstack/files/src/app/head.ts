import { brand } from "@/wardstack/theme";

/** `head` for a route: "<page> · <brand>". */
export function pageHead(title: string) {
  return () => ({ meta: [{ title: `${title} · ${brand.name}` }] });
}
