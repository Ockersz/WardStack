# Design note: dark mode (light, dark and system color modes)

Status: **accepted** (all six recommendations in §9). Steps 1 (shared palette), 2 (dark palette, system mode) and 3 (toggle and cookie) are built. Step 4 (docs) is folded into each step: AGENTS.md, the knowledge base and this note are up to date.
Audience: WardStack maintainers and agents working in this repository.

## Changes made during implementation

The sections below are the design as accepted. Building it changed or settled these points.

Step 1 (shared palette, light only):

- **Token names.** `neutralPalette.light` in `src/wardstack/theme.ts` holds `bg`, `surface`, `surfaceMuted`, `surfaceHover`, `border`, `borderStrong`, `divider`, `text`, `textBody`, `textMuted`, `textFaint`, `disabledBg`, `danger`, `dangerHover`, `dangerForeground`, `shadowSm`, `shadowLg` and five tones (`neutral`, `info`, `success`, `warning`, `danger`, each `bg`/`text`/`border`). They are emitted as `--ws-<kebab-name>` and `--ws-<tone>-<part>`, plus `--ws-sidebar-width`. `themeToCssText()` also sets `color-scheme: light`, which the kits no longer set themselves.
- **Tailwind class names:** `bg-page`, `bg-surface`, `bg-surface-muted`, `bg-surface-hover`, `border-line`, `border-line-strong`, `divide-divider`, `text-fg`, `text-fg-body`, `text-fg-muted`, `text-fg-faint`, `bg-disabled`, `bg-danger`, and `bg-tone-<tone>` / `text-tone-<tone>-fg` / `border-tone-<tone>-line`. The sidebar overlays use `sidebar-foreground/10` instead of `white/10`, as vanilla already did, so the boundary rule needs no exception.
- **The boundary rule covers every kit,** not only Tailwind: no hex color, no `rgb()`/`hsl()` and (Tailwind) no palette class anywhere in `templates/ui/`.
- **The generated project's security check** (`ui-styling`) exempts `src/wardstack/theme.ts`, the one file outside `src/ui/` that holds colors.
- **Small visible changes, to make the kits match:**
  - Tailwind's badges and alerts take vanilla's tone shades (badge text one step darker; alert text one step lighter).
  - The invalid-input border is the danger red (`#dc2626`) instead of `red-500`.
  - MUI now takes the page background, paper, text, divider and error colors from the palette instead of MUI's black-alpha defaults. MUI's info/success/warning chips and alerts still use MUI's own status colors. Step 2 decides whether to map them.
- **The full-height sidebar background** is a `linear-gradient` on the shell's flex container, at the sidebar's width, in all three kits.
- **The core unit test** `src/wardstack/theme.test.ts` checks 4.5:1 for the text pairs the kits draw, and that the kit's files use only `--ws-*` names the theme defines.
- **Found while testing, for step 2:**
  - Placeholder text (`textFaint`, `#94a3b8` on white) is about 2.6:1.
  - Input borders (`borderStrong` on white) are about 1.5:1.
  - Both were like this before step 1, in every kit. Step 2 fixed them (below).

Step 2 (dark palette and system mode):

- **The default is `colorMode: "system"` from step 2,** not `"light"` until step 3. Following the operating system is complete without a toggle, and the browser test needs it to check dark pages.
- **The MUI risk (§7.1) is solved without a script.** MUI's theme uses `cssVariables: { colorSchemeSelector: "media" }` with a light and a dark `colorSchemes`. `createWardstackTheme` wraps two theme functions so MUI uses the same selectors as the other kits (`colorSchemeRules` and `colorSchemeConditions` in core):
  - `theme.generateStyleSheets` moves MUI's dark variables from the bare `@media (prefers-color-scheme: dark) :root` rule to `:root[data-theme="dark"]` and, in system mode, `@media (...) { :root:not([data-theme]) }`. It throws if MUI's output changes shape, and `src/ui/mui-theme.test.ts` checks the result.
  - `theme.applyStyles("dark", ...)`, which MUI components use for dark-only styles, emits the same conditions.
  - The provider gets `defaultMode="light"` and `storageManager={null}`. MUI's own JavaScript mode state then never changes and nothing is stored in `localStorage`, so the server and the browser render identical markup. The colors change through CSS variables only.
  - Kit code reads `theme.vars.palette` (CSS variables), never `theme.palette` (resolved light colors).
  - `MuiPaper` has `backgroundImage: "none"`: MUI's dark mode otherwise lightens raised surfaces (the login card turned gray), and cards should use the shared surface color like the other kits.
- **Neither fallback in §7.1 was needed.**
- **Placeholder and input-border contrast raised** in the light palette: `textFaint` `#687387` (4.5:1 on the page) and `borderStrong` `#8591a4` (3:1). MUI's outlined inputs use `var(--ws-border-strong)` too. The secondary link-button border is `var(--ws-border-strong)` as well.
- **`--ws-primary-text`** is per scheme, from `withContrast()` in the new pure module `src/wardstack/color.ts` (contrast, mix). It is used for text links, focus outlines and input focus rings in every kit. Buttons and checkboxes keep `--ws-primary`.
- **`--ws-sidebar-border`** (transparent in light, a slate hairline in dark) is the sidebar's right edge.
- **`ThemeSettings`** (in `theme.ts`) is the widened type of the config's `theme` section, so helpers and tests can take other brand colors and modes.
- **MUI's info, success and warning colors stay MUI's own.** MUI already gives them dark variants, and they read well in both modes.
- **Tests:**
  - `theme.test.ts` checks both palettes: 4.5:1 for text (placeholders included), 3:1 for input borders, the same keys in both, `--ws-primary-text` for eight brand colors from white to black, and the rule placement for all three modes.
  - `tests/browser.mjs` checks the light page in the main (light) context. A second context with `colorScheme: "dark"` signs in and checks that `/jobs`, the access page and a form are dark with light text, with no console errors or hydration warnings.

Step 3 (toggle and cookie):

- **The toggle is a native `<select>` labeled "Theme"** with three options: the configured default ("System", or "Default (light)"/"Default (dark)"), Light and Dark. It uses the same native-form semantics as every other kit control and is easy to test. It sits in the sidebar under the nav (`AppShell`) and centered under the login card (`AuthLayout`), styled like the organization switcher.
- **`ColorModeToggleProps` is empty.** Kits decide where the toggle goes. MUI uses an internal `ColorModeMenu({ centered })` for the two placements; Tailwind uses an `in-[.ws-auth]` variant.
- **The choice reaches the toggle through a small client context per kit** (`ColorModeProvider` in `src/ui/color-mode.tsx`), filled by `ThemeProvider` from its new `colorMode` prop, so the menu's server-rendered value matches the cookie and hydration is clean. Core stays React-free: `src/wardstack/color-mode.ts` holds the cookie name, `parseColorMode`, `colorModeAttributes`, `colorModeCookie`, `applyColorMode` (DOM only), `colorModeOptions` and `showColorModeToggle`.
- **The config setting is `colorModeToggle: true`** (§4 named it this way).
- **Switching does not call the server.** `applyColorMode` sets the attribute and the cookie. The next server render (a reload, `router.refresh`, `revalidatePath`, `router.invalidate`) reads the same cookie, so React never puts back an old value.
- **TanStack Start** loads the cookie in the root route's loader (`loadColorMode` server function) with `staleTime: Infinity`, so navigation does not call it again.
- **Tests:**
  - `color-mode.test.ts`: the allow-list (tampered values), attributes, cookie text, `applyColorMode` on a fake document, option labels.
  - `tests/smoke.mjs`: no cookie means no `data-theme`; `ws_theme=dark`/`light` render the attribute; a tampered cookie is ignored and not reflected.
  - `tests/browser.mjs`: choose Dark (the page turns dark at once), reload (the server renders `data-theme="dark"` and the menu shows Dark), choose System (back to light in a light browser), reload (remembered). The menu is also checked on the login page in the dark browser.

## 1. Where things stand

Generated projects have one light theme, in every UI kit.

- `wardstack.config.ts` sets the **brand**: `primary`, `primaryForeground`, `sidebarBg`, `sidebarForeground`, `accent`, `radius`, `denseTables`. `themeToCssText()` (`src/wardstack/theme.ts`) turns them into `--ws-*` variables on `:root`.
- The **neutral palette** (page background, surfaces, borders, text, the red/green/amber status colors) is not in the config. Each kit hardcodes it, in a different way:

| Kit | Neutrals today | Work for dark mode |
|---|---|---|
| `vanilla` | `--wsv-*` variables on `:root` in `styles.css`, `color-scheme: light` | Small: add a dark set of the same variables |
| `tailwind` | 81 uses of palette classes in `src/ui/*.tsx` (`bg-white`, `text-slate-900`, `bg-red-50`, ...), `body { bg-slate-50 }`, `color-scheme: light` | Medium: replace each class with a semantic token |
| `mui` | MUI's default light palette, plus `grey.50` on table heads (`display.tsx`) | Medium: `colorSchemes` for light and dark, and an open question (§7) |

- The sidebar is already dark: `sidebarBg` is a brand color mixed with near-black (`sidebarBackground()` in `cli/src/brand.ts`), with `#f8fafc` text.
- There is no Content-Security-Policy header today, so an inline script would not be blocked. The design below avoids needing one anyway.

## 2. Goals and non-goals

Goals:

- Three color modes: **light**, **dark** and **system** (follow the operating system).
- People switch modes with a toggle in the app shell and on the login page. The choice is remembered.
- The first paint is already in the right mode: no white flash, no hydration warning.
- One set of neutral color tokens shared by every kit, so the three kits look alike in both modes and a new kit knows exactly what to implement.
- Contrast is checked by tests in both modes, not by eye.

Non-goals for version 1:

- Storing the choice per user in the database (it follows the browser, see §4).
- Brand themes beyond dark mode (high contrast, several brand palettes).
- Charts or images that change with the mode (there are none yet).

## 3. Color tokens move into core

Core defines the neutral palette for both modes, next to the brand values, in `src/wardstack/theme.ts` (pure TypeScript, like today):

```ts
// Sketch. Names are final once step 1 merges; values follow the current slate look.
export const neutralPalette = {
  light: { bg: "#f8fafc", surface: "#ffffff", surfaceMuted: "#f8fafc", border: "#e2e8f0", borderStrong: "#cbd5e1",
           text: "#0f172a", textBody: "#334155", textMuted: "#64748b", textFaint: "#94a3b8", disabledBg: "#f1f5f9",
           danger: "#dc2626", dangerSoft: "#fef2f2", success: "#047857", successSoft: "#ecfdf5", warning: "#b45309", warningSoft: "#fffbeb" },
  dark:  { bg: "#0b1120", surface: "#111827", ... },
} as const;
```

`themeToCssText()` emits them as `--ws-*` variables (`--ws-bg`, `--ws-surface`, `--ws-text`, `--ws-danger-soft`, ...):

```css
:root { color-scheme: light; --ws-bg: ...; ... }                       /* light (default) */
:root[data-theme="dark"] { color-scheme: dark; --ws-bg: ...; ... }     /* chosen dark */
@media (prefers-color-scheme: dark) {
  :root:not([data-theme]) { color-scheme: dark; --ws-bg: ...; ... }    /* system, OS is dark */
}
```

- **The CSS decides "system" mode, not JavaScript.** No `data-theme` attribute means "follow the OS", so the server never needs to know the OS setting.
- `color-scheme` makes native controls (scrollbars, `<select>` popups, date inputs, checkboxes in vanilla) follow the mode.
- Every kit reads these variables. Vanilla's `--wsv-*` names become the `--ws-*` ones. Tailwind maps them in `@theme inline` (`bg-surface`, `text-muted`, `border-line`, ...) instead of using `dark:` variants on every class. MUI builds `colorSchemes.light` and `colorSchemes.dark` from the same `neutralPalette` object, because MUI needs real colors to compute hover and alpha shades.
- **The brand in dark mode.** Buttons keep `primary` as their fill (their text already has checked contrast). Text links and focus rings drawn in `primary` on a dark surface can fail contrast for dark brand colors. Core derives `--ws-primary-text` for each mode: `primary` if it reaches 4.5:1 on that mode's surface, otherwise `primary` lightened until it does. The `contrast()` helpers move from `cli/src/brand.ts` into core, so the result stays correct when a developer edits `primary` later. An optional `theme.darkPrimary` in the config overrides the derived value.
- **The sidebar stays the same in both modes.** It is already dark and carries the brand. Against a dark page it needs a visible edge, so the dark palette includes a `sidebarBorder`.

## 4. How the mode is chosen and remembered

The config gains one setting:

```ts
theme: {
  ...,
  /** Mode for visitors who have not picked one. "system" follows the OS. */
  colorMode: "system",          // "light" | "dark" | "system"
  /** Show the light/dark/system toggle. false: everyone gets colorMode. */
  colorModeToggle: true,
}
```

The visitor's choice is a **cookie**, `ws_theme`, with the value `light` or `dark` (no cookie means "use `colorMode`"). The attributes are `Path=/; SameSite=Lax; Max-Age=1 year`. Production adds `Secure`. It is not `HttpOnly`: the toggle writes it in the browser, and it holds no secret.

- **The server reads it on every request** and renders `<html data-theme="dark">` (or `"light"`, or no attribute for system). The HTML arrives in the right mode, so there is no flash and no inline script.
- **The value is allow-listed.** `parseColorMode(value)` in a new pure core module, `src/wardstack/color-mode.ts`, returns `"light" | "dark" | null`. Anything else is treated as no cookie, so a tampered cookie cannot inject an attribute value.
- **The toggle** (a client component) sets the attribute on `<html>` at once, writes the cookie, and does no server round trip. It is not a permission or a security setting, so it has no server check, no audit entry and no `permissions.config.ts` slug.
- **Why a cookie and not `localStorage`:** with `localStorage` the server cannot know the mode. It would need an inline script before paint plus `suppressHydrationWarning` on `<html>` (the `next-themes` approach), and `browser.mjs` fails on hydration warnings for a good reason.
- **Why not per user in the database:** it would need a new `users` column in both databases and a `DataStore` change, and the login page would still need a per-browser value. A cookie covers both. Per-user sync can come later without changing this design.

## 5. Contract changes

| Change | Where | Implemented by |
|---|---|---|
| `neutralPalette`, `--ws-*` neutral and `--ws-primary-text` variables, `themeToCssText()` emits light, dark and system blocks | `src/wardstack/theme.ts` (core) | core |
| `ColorMode` type, `COLOR_MODE_COOKIE`, `parseColorMode`, `colorModeAttributes(mode)` (returns `{ "data-theme": ... }` or `{}`) | new `src/wardstack/color-mode.ts` (core, pure) | core |
| `ThemeProviderProps` gains `colorMode: "light" \| "dark" \| null` (the parsed cookie), so the toggle renders the right state on the server | `src/wardstack/ui-contract.ts` | all three kits |
| `UiKit` gains `ColorModeToggle`. `AppShell` and `AuthLayout` render it themselves when `colorModeToggle` is on, so pages and frameworks never place it | `ui-contract.ts` | all three kits |
| Root layout reads the cookie and spreads `colorModeAttributes(mode)` on `<html>` | `app/layout.tsx` (Next), `routes/__root.tsx` (TanStack) | both frameworks |

- A `data-theme` attribute on `<html>` is not styling, so it passes the boundary rule "no `className=` or `style=` in framework code".
- **Next.js:** reading `cookies()` in the root layout makes every route dynamic. Almost every route already is (each reads the session), so this changes little, but step 2 checks the `next build` route table.
- **TanStack Start:** the root route reads the cookie in a server function (`getCookie`) in its `beforeLoad`, so the value is in the SSR HTML.

## 6. Per-kit plan

- **vanilla:** rename `--wsv-*` neutrals to the core `--ws-*` tokens (keep the font, shadow and sidebar-mix variables), and remove `color-scheme: light` from `styles.css`. `ColorModeToggle` is a native `<select>` or three radio buttons, no dependency.
- **tailwind:** map the tokens in `@theme inline` and replace the 81 palette classes one for one (`bg-white` → `bg-surface`, `text-slate-500` → `text-muted`, `bg-red-50 text-red-900 ring-red-200` → `bg-danger-soft text-danger-strong ring-danger-line`). A new boundary rule forbids raw palette classes (`slate-`, `gray-`, `white`, `red-`, ...) in `ui/tailwind/files/src/ui/` except the sidebar's `white/10` overlays, so a later component cannot bring hardcoded light colors back.
- **mui:** `createTheme({ cssVariables: { colorSchemeSelector: ... }, colorSchemes: { light, dark } })` built from `neutralPalette`. `grey.50` on table heads becomes `background.default` or a token. MUI components then read CSS variables, so changing the attribute restyles them without a re-render.

## 7. Risks and open questions

1. **MUI "system" mode without a script.** MUI can follow a `data-theme` attribute or the `prefers-color-scheme` media query. It is not yet confirmed that MUI 9 can do both from CSS alone ("attribute if present, otherwise media query"), as the plain CSS in §3 does. Step 2 starts with a prototype.
   - Fallback A: MUI's own `InitColorSchemeScript` (a small inline script, allowed because there is no CSP), only in the MUI kit.
   - Fallback B: for MUI only, "system" without a cookie renders light until the visitor picks a mode.
2. **Emotion SSR on TanStack.** The per-request Emotion cache must still produce identical HTML in both modes. With `cssVariables`, the styles are the same and only variable values differ, so this should hold. The browser test in dark mode verifies it.
3. **Contrast of derived colors.** Status badges, disabled inputs and placeholder text are the usual failures in dark palettes. They are covered by the unit test in §8, not by eye.
4. **Full-page screenshots.** Not related to dark mode, but found while looking at the shell: the sticky sidebar is one viewport tall, so `fullPage` screenshots (e.g. `browser-failure.png`) show it shifted with a white strip above it. A full-height sidebar background column, added in step 1, fixes that, and the dark page would otherwise make the gap more visible.

## 8. Tests

- **Core unit tests** (`theme.test.ts`, `color-mode.test.ts`, no database):
  - `parseColorMode` accepts only `light` and `dark`;
  - every text and background pair reaches 4.5:1 in both modes (3:1 for borders and focus rings);
  - `--ws-primary-text` reaches 4.5:1 for a range of brand colors (light, mid and very dark);
  - the CSS text contains the light, dark and system blocks.
- **CLI tests:**
  - boundary rule for Tailwind palette classes;
  - every kit's `styles.css` has no hardcoded neutral hex outside the token definitions;
  - `compose.test.ts` checks that each root layout spreads `colorModeAttributes`.
- **`tests/smoke.mjs`:** a request with `ws_theme=dark` gets `<html data-theme="dark">`; `ws_theme=<script>` and no cookie get no attribute.
- **`tests/browser.mjs`:**
  - a second browser context with `colorScheme: "dark"` and no cookie opens the login page, jobs and the Role Matrix. The body background is dark and there are no console errors or hydration warnings;
  - in the main context, pick Dark with the toggle, reload: `<html data-theme="dark">` and the toggle shows Dark; pick Light; pick System.
- The release gate (`test:full`) is unchanged otherwise. All 72 combinations must pass before each step merges.

## 9. Decisions needed (with recommendations)

1. **Who chooses the mode?** Recommended: each visitor, with a toggle, defaulting to `colorMode` from the config. Alternatives: OS only (no toggle), or developer only (config).
2. **Where is the choice stored?** Recommended: a `ws_theme` cookie per browser. Per-user storage in the database can come later.
3. **Default for new projects:** recommended `"system"`. Existing projects are not regenerated, so they stay light.
4. **Sidebar:** recommended the same brand-tinted dark sidebar in both modes, with a border in dark mode.
5. **Tailwind:** recommended semantic token classes plus a boundary rule, not `dark:` variants.
6. **Ship in steps**, as in §10.

## 10. Steps

1. **Tokens, light only.** Core `neutralPalette` and the light variables. All three kits use the tokens instead of hardcoded neutrals. Add the Tailwind boundary rule and the full-height sidebar background. This should be no visible change: compare screenshots before and after.
2. **Dark palette and system mode.** Dark and system CSS blocks, MUI `colorSchemes` (prototype first, §7.1), `--ws-primary-text`, contrast tests, and the browser test with `colorScheme: "dark"`. Default `colorMode: "light"` until step 3.
3. **Toggle and cookie.** `color-mode.ts`, the `ThemeProviderProps` and `UiKit` changes, `ColorModeToggle` in all kits, both root layouts, smoke and browser checks. The default becomes `"system"`.
4. **Docs.** AGENTS.md (contracts table, "Adding a new option": a new kit must implement both modes), the knowledge base §4, `cli/README.md`.
