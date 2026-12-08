"use client";

import CssBaseline from "@mui/material/CssBaseline";
import { ThemeProvider as MuiThemeProvider } from "@mui/material/styles";
import type { ReactNode } from "react";
import { createWardstackTheme } from "./mui-theme";

// The theme object holds functions, so it is built here, in a client module,
// instead of being passed from a server component.
const theme = createWardstackTheme();

export function MuiRoot({ children }: { children: ReactNode }) {
  return (
    <MuiThemeProvider theme={theme}>
      <CssBaseline />
      {children}
    </MuiThemeProvider>
  );
}
