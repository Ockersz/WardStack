"use client";

import CssBaseline from "@mui/material/CssBaseline";
import { ThemeProvider as MuiThemeProvider } from "@mui/material/styles";
import type { ReactNode } from "react";
import { createWardstackTheme } from "./mui-theme";

// The theme object holds functions, so it is built here, in a client module,
// instead of being passed from a server component.
const theme = createWardstackTheme();

// Light and dark are switched by CSS alone (variables on <html data-theme> or
// the OS media query, see ./mui-theme.ts). MUI's own mode state stays "light"
// and is not stored, so the server and the browser render the same markup.

export function MuiRoot({ children }: { children: ReactNode }) {
  return (
    <MuiThemeProvider theme={theme} defaultMode="light" storageManager={null}>
      <CssBaseline />
      {children}
    </MuiThemeProvider>
  );
}
