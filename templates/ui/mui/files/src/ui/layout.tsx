"use client";

import Box from "@mui/material/Box";
import MuiStack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import type { Gap, GridProps, InlineProps, PageHeaderProps, StackProps, TextProps } from "@/wardstack/ui-contract";

/** Theme spacing units (8px each). */
const gaps: Record<Gap, number> = { xs: 0.5, sm: 1, md: 2, lg: 3 };

export function Stack({ gap = "md", children }: StackProps) {
  return <MuiStack spacing={gaps[gap]}>{children}</MuiStack>;
}

const justify = { start: "flex-start", center: "center", end: "flex-end", between: "space-between" } as const;

export function Inline({ gap = "sm", align = "start", wrap = true, children }: InlineProps) {
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: gaps[gap], justifyContent: justify[align], flexWrap: wrap ? "wrap" : "nowrap" }}>
      {children}
    </Box>
  );
}

const columns = {
  1: { xs: "1fr" },
  2: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" },
  3: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", lg: "repeat(3, minmax(0, 1fr))" },
  4: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", lg: "repeat(4, minmax(0, 1fr))" },
} as const;

export function Grid({ cols = 2, gap = "md", children }: GridProps) {
  return <Box sx={{ display: "grid", gridTemplateColumns: columns[cols], gap: gaps[gap] }}>{children}</Box>;
}

export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <Box sx={{ mb: 3, display: "flex", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 2 }}>
      <div>
        <Typography component="h1" variant="h5" sx={{ fontWeight: 600 }}>
          {title}
        </Typography>
        {description && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {description}
          </Typography>
        )}
      </div>
      {actions && <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>{actions}</Box>}
    </Box>
  );
}

const tones = { default: "text.primary", muted: "text.secondary", danger: "error.main" } as const;
const weights = { normal: 400, medium: 500, bold: 600 } as const;

export function Text({ tone = "default", size = "sm", weight = "normal", mono, children }: TextProps) {
  return (
    <Typography
      component="span"
      variant={size === "sm" ? "body2" : "body1"}
      sx={{ color: tones[tone], fontWeight: weights[weight], fontFamily: mono ? "monospace" : undefined }}
    >
      {children}
    </Typography>
  );
}
