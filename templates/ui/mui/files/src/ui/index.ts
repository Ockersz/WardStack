/**
 * UI adapter: MUI (Material UI).
 * Implements the UiKit contract from src/wardstack/ui-contract.ts.
 * Pages import only from "@/ui". The MUI theme is built from wardstack.config.ts (./mui-theme.ts);
 * Next.js SSR glue (./cache-provider.tsx) comes from the framework pair folder.
 */
import type { UiKit } from "@/wardstack/ui-contract";
import { Button } from "./button";
import { LinkButton, TextLink } from "./links";
import { Alert, Badge, Card, EmptyState, Table, TBody, Td, Th, THead, Tr } from "./display";
import { Checkbox, Field, Fieldset, Input, Select, Textarea } from "./form";
import { Grid, Inline, PageHeader, Stack, Text } from "./layout";
import { ColorModeToggle } from "./color-mode";
import { AppShell, AuthLayout } from "./shell";
import { ThemeProvider } from "./theme-provider";

export {
  Alert,
  AppShell,
  AuthLayout,
  Badge,
  Button,
  Card,
  Checkbox,
  ColorModeToggle,
  EmptyState,
  Field,
  Fieldset,
  Grid,
  Inline,
  Input,
  LinkButton,
  PageHeader,
  Select,
  Stack,
  Table,
  TBody,
  Td,
  Text,
  Textarea,
  TextLink,
  Th,
  THead,
  ThemeProvider,
  Tr,
};

/** Compile-time proof that this adapter implements the whole contract. */
export const uiKit = {
  ThemeProvider,
  Button,
  LinkButton,
  TextLink,
  Input,
  Textarea,
  Select,
  Checkbox,
  Field,
  Fieldset,
  Card,
  Table,
  THead,
  TBody,
  Tr,
  Th,
  Td,
  Badge,
  Alert,
  Stack,
  Inline,
  Grid,
  PageHeader,
  Text,
  EmptyState,
  AppShell,
  AuthLayout,
  ColorModeToggle,
} satisfies UiKit;
