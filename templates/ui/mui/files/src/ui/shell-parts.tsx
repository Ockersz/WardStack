"use client";

import Box from "@mui/material/Box";
import MuiButton from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import NativeSelect from "@mui/material/NativeSelect";
import OutlinedInput from "@mui/material/OutlinedInput";
import Paper from "@mui/material/Paper";
import { alpha, styled } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import type { AppShellProps, AuthLayoutProps, Brand, OrganizationSwitcherProps } from "@/wardstack/ui-contract";
import { ColorModeMenu } from "./color-mode";
import { sidebarColors } from "./mui-theme";

const sidebar = sidebarColors();
/** Translucent overlays on the sidebar, derived from its configured foreground color. */
const overlay = (amount: number) => alpha(sidebar.fg, amount);

function Logo({ brand }: { brand: Brand }) {
  if (brand.logoUrl) {
    return <Box component="img" src={brand.logoUrl} alt={brand.name} sx={{ width: 36, height: 36, borderRadius: 1, objectFit: "contain" }} />;
  }
  return (
    <Box
      aria-hidden
      sx={{ width: 36, height: 36, flexShrink: 0, display: "grid", placeItems: "center", borderRadius: 1, bgcolor: "primary.main", color: "primary.contrastText", fontSize: "0.875rem", fontWeight: 700 }}
    >
      {brand.logoText}
    </Box>
  );
}

export function OrganizationSwitcher({ current, options, action }: OrganizationSwitcherProps) {
  const label = (
    <Typography component="span" variant="caption" sx={{ display: "block", opacity: 0.7 }}>
      Organization
    </Typography>
  );
  if (options.length <= 1) {
    return (
      <Box sx={{ px: 2.5, pb: 2 }}>
        {label}
        <Typography variant="body2" noWrap sx={{ fontWeight: 500 }}>
          {current.name}
        </Typography>
      </Box>
    );
  }
  return (
    <Box component="form" action={action} sx={{ px: 2.5, pb: 2 }}>
      <Box component="label" htmlFor="ws-organization" sx={{ display: "block", mb: 0.75 }}>
        {label}
      </Box>
      <Box sx={{ display: "flex", gap: 1 }}>
        <NativeSelect
          id="ws-organization"
          name="organizationId"
          defaultValue={current.id}
          input={<OutlinedInput size="small" />}
          sx={{
            flex: 1,
            minWidth: 0,
            color: "inherit",
            bgcolor: overlay(0.08),
            fontSize: "0.875rem",
            "& .MuiNativeSelect-icon": { color: "inherit" },
            "& .MuiOutlinedInput-notchedOutline": { borderColor: overlay(0.25) },
            "& option": { color: "text.primary" },
          }}
        >
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </NativeSelect>
        <MuiButton type="submit" size="small" color="inherit" sx={{ bgcolor: overlay(0.1), "&:hover": { bgcolor: overlay(0.2) } }}>
          Switch
        </MuiButton>
      </Box>
    </Box>
  );
}

/** Sidebar + main column. The sidebar content is assembled by AppShell (./shell.tsx). */
export function ShellFrame({ sidebar: content, children }: { sidebar: ReactNode; children: ReactNode }) {
  return (
    <Box
      sx={{
        minHeight: "100vh",
        display: { md: "flex" },
        // Paints the sidebar color down the whole page, also past one screen height
        // (full-page screenshots), while the sticky sidebar stays one screen tall.
        background: { md: `linear-gradient(to right, ${sidebar.bg} var(--ws-sidebar-width), transparent 0)` },
      }}
    >
      <Box
        component="aside"
        sx={{
          display: "flex",
          flexDirection: "column",
          bgcolor: sidebar.bg,
          color: sidebar.fg,
          width: { md: "var(--ws-sidebar-width)" },
          borderRight: { md: "1px solid var(--ws-sidebar-border)" },
          flexShrink: { md: 0 },
          position: { md: "sticky" },
          top: { md: 0 },
          height: { md: "100vh" },
        }}
      >
        {content}
      </Box>
      <Box component="main" sx={{ minWidth: 0, flex: 1, px: { xs: 2, sm: 4 }, py: { xs: 3, sm: 4 } }}>
        <Box sx={{ mx: "auto", maxWidth: 1152 }}>{children}</Box>
      </Box>
    </Box>
  );
}

export function SidebarBrand({ brand }: { brand: Brand }) {
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, px: 2.5, py: 2.5 }}>
      <Logo brand={brand} />
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="body2" noWrap sx={{ fontWeight: 600 }}>
          {brand.name}
        </Typography>
        {brand.tagline && (
          <Typography variant="caption" noWrap sx={{ display: "block", opacity: 0.7 }}>
            {brand.tagline}
          </Typography>
        )}
      </Box>
    </Box>
  );
}

export function SidebarNav({ children }: { children: ReactNode }) {
  return (
    <Box component="nav" aria-label="Main" sx={{ flex: 1, px: 1.5, pb: 2, display: "flex", flexDirection: "column", gap: 0.5 }}>
      {children}
    </Box>
  );
}

/** The visible part of a sidebar link; the <a> comes from the framework's LinkComponent. */
export const NavLinkFace = styled("span", {
  shouldForwardProp: (prop) => prop !== "active",
})<{ active: boolean }>(({ theme, active }) => ({
  display: "block",
  padding: theme.spacing(1, 1.5),
  borderRadius: theme.shape.borderRadius,
  fontSize: theme.typography.pxToRem(14),
  fontWeight: 500,
  ...(active
    ? { backgroundColor: theme.palette.primary.main, color: theme.palette.primary.contrastText }
    : { opacity: 0.85, "a:hover > &": { opacity: 1, backgroundColor: overlay(0.1) } }),
}));

export function SidebarFooter({ user, children }: { user?: AppShellProps["user"]; children?: ReactNode }) {
  return (
    <Box sx={{ px: 2.5, py: 2, borderTop: 1, borderColor: overlay(0.12), display: "flex", flexDirection: "column", gap: 1.5 }}>
      {user && (
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="body2" noWrap sx={{ fontWeight: 500 }}>
            {user.name}
          </Typography>
          {user.detail && (
            <Typography variant="caption" noWrap sx={{ display: "block", opacity: 0.7 }}>
              {user.detail}
            </Typography>
          )}
          {!!user.badges?.length && (
            <Box sx={{ mt: 0.75, display: "flex", flexWrap: "wrap", gap: 0.5 }}>
              {user.badges.map((b) => (
                <Chip key={b} label={b} size="small" sx={{ height: 20, fontSize: "0.6875rem", color: "inherit", bgcolor: overlay(0.12) }} />
              ))}
            </Box>
          )}
        </Box>
      )}
      {children}
    </Box>
  );
}

export function AuthLayout({ brand, title, description, footer, children }: AuthLayoutProps) {
  return (
    <Box sx={{ minHeight: "100vh", display: "grid", placeItems: "center", bgcolor: sidebar.bg, px: 2, py: 6 }}>
      <Box sx={{ width: "100%", maxWidth: 448 }}>
        <Box sx={{ mb: 3, display: "flex", alignItems: "center", justifyContent: "center", gap: 1.5, color: sidebar.fg }}>
          <Logo brand={brand} />
          <div>
            <Typography variant="h6" component="p" sx={{ fontWeight: 600, lineHeight: 1.3 }}>
              {brand.name}
            </Typography>
            {brand.tagline && (
              <Typography variant="caption" sx={{ opacity: 0.7 }}>
                {brand.tagline}
              </Typography>
            )}
          </div>
        </Box>
        <Paper elevation={8} sx={{ p: { xs: 3, sm: 4 } }}>
          <Typography component="h1" variant="h6" sx={{ fontWeight: 600 }}>
            {title}
          </Typography>
          {description && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              {description}
            </Typography>
          )}
          <Box sx={{ mt: 3 }}>{children}</Box>
        </Paper>
        {footer && <Box sx={{ mt: 3 }}>{footer}</Box>}
        <ColorModeMenu centered />
      </Box>
    </Box>
  );
}
