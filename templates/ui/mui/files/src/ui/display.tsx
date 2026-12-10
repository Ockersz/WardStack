"use client";

import MuiAlert, { type AlertColor } from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Box from "@mui/material/Box";
import Chip, { type ChipProps } from "@mui/material/Chip";
import Paper from "@mui/material/Paper";
import MuiTable from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import type {
  AlertProps,
  BadgeProps,
  CardProps,
  EmptyStateProps,
  TableCellProps,
  TablePartProps,
  TableProps,
  Tone,
} from "@/wardstack/ui-contract";

export function Card({ title, description, actions, children }: CardProps) {
  return (
    <Paper component="section" variant="outlined">
      {(title || actions) && (
        <Box
          component="header"
          sx={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", justifyContent: "space-between", gap: 1.5, px: 2.5, py: 2, borderBottom: 1, borderColor: "divider" }}
        >
          <div>
            {title && (
              <Typography component="h2" variant="subtitle1" sx={{ fontWeight: 600 }}>
                {title}
              </Typography>
            )}
            {description && (
              <Typography variant="body2" color="text.secondary">
                {description}
              </Typography>
            )}
          </div>
          {actions && <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>{actions}</Box>}
        </Box>
      )}
      {children !== undefined && <Box sx={{ px: 2.5, py: 2 }}>{children}</Box>}
    </Paper>
  );
}

export function Table({ children }: TableProps) {
  return (
    <TableContainer component={Paper} variant="outlined">
      <MuiTable>{children}</MuiTable>
    </TableContainer>
  );
}

export function THead({ children }: TablePartProps) {
  return <TableHead sx={{ bgcolor: "var(--ws-surface-muted)" }}>{children}</TableHead>;
}

export function TBody({ children }: TablePartProps) {
  return <TableBody>{children}</TableBody>;
}

export function Tr({ children }: TablePartProps) {
  return <TableRow hover>{children}</TableRow>;
}

export function Th({ children, align = "left", colSpan }: TableCellProps) {
  return (
    <TableCell
      component="th"
      scope="col"
      align={align}
      colSpan={colSpan}
      sx={{ fontSize: "0.75rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em", color: "text.secondary" }}
    >
      {children}
    </TableCell>
  );
}

export function Td({ children, align = "left", colSpan }: TableCellProps) {
  return (
    <TableCell align={align} colSpan={colSpan}>
      {children}
    </TableCell>
  );
}

const chipColors: Record<Tone, ChipProps["color"]> = {
  neutral: "default",
  info: "info",
  success: "success",
  warning: "warning",
  danger: "error",
};

export function Badge({ tone = "neutral", children }: BadgeProps) {
  return <Chip size="small" variant="outlined" color={chipColors[tone]} label={children} sx={{ fontWeight: 500 }} />;
}

const severities: Record<Tone, AlertColor> = {
  neutral: "info",
  info: "info",
  success: "success",
  warning: "warning",
  danger: "error",
};

export function Alert({ tone = "info", title, children }: AlertProps) {
  return (
    <MuiAlert severity={severities[tone]} variant="outlined" role={tone === "danger" ? "alert" : "status"}>
      {title && <AlertTitle>{title}</AlertTitle>}
      {children}
    </MuiAlert>
  );
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <Paper variant="outlined" sx={{ borderStyle: "dashed", px: 3, py: 6, textAlign: "center" }}>
      <Typography variant="subtitle2">{title}</Typography>
      {description && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {description}
        </Typography>
      )}
      {action && <Box sx={{ mt: 2, display: "flex", justifyContent: "center" }}>{action}</Box>}
    </Paper>
  );
}
