/**
 * The UI contract. Every UI adapter (Tailwind, MUI, vanilla CSS, ...) exports
 * components with exactly these props from `@/ui`, and proves it with
 * `export const uiKit = { ... } satisfies UiKit`.
 *
 * Pages use only these components. They never use class names, inline styles
 * or a UI library directly, so swapping the UI adapter needs no page changes.
 */
import type {
  ButtonHTMLAttributes,
  ComponentType,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import type { ColorModeChoice } from "./color-mode";

export type Tone = "neutral" | "info" | "success" | "warning" | "danger";
export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type Size = "sm" | "md";
export type Gap = "xs" | "sm" | "md" | "lg";

/** Frameworks pass their client-side link (e.g. next/link). Defaults to <a>. */
export type LinkComponent = ComponentType<{
  href: string;
  className?: string;
  children?: ReactNode;
  "aria-current"?: "page" | undefined;
}>;

export interface ThemeProviderProps {
  /**
   * The visitor's choice from the color mode cookie (parseColorMode), read by
   * the root layout, which also puts it on <html data-theme>. The kit hands
   * it to ColorModeToggle so the menu renders the right value on the server.
   */
  colorMode: ColorModeChoice;
  children: ReactNode;
}

/**
 * The Theme menu: the configured default, Light or Dark. It switches the page
 * at once and remembers the choice (applyColorMode in @/wardstack/color-mode).
 * AppShell and AuthLayout render it themselves when theme.colorModeToggle is
 * on; pages never place it.
 */
export type ColorModeToggleProps = Record<string, never>;

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: Size;
}

export interface LinkButtonProps {
  href: string;
  children: ReactNode;
  variant?: ButtonVariant;
  size?: Size;
  LinkComponent?: LinkComponent;
}

/** An inline text link (e.g. a row title in a table). */
export interface TextLinkProps {
  href: string;
  children: ReactNode;
  LinkComponent?: LinkComponent;
}

export type InputProps = InputHTMLAttributes<HTMLInputElement>;
export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>;

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  options: { value: string; label: string }[];
  /** Adds an empty first option with this label. */
  placeholder?: string;
}

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label?: ReactNode;
}

export interface FieldProps {
  label: ReactNode;
  htmlFor: string;
  hint?: ReactNode;
  error?: string;
  children: ReactNode;
}

/** `disabled` disables every control inside (native <fieldset disabled>). */
export interface FieldsetProps {
  legend?: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  children: ReactNode;
}

export interface CardProps {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}

export interface TableProps {
  children: ReactNode;
}
export interface TablePartProps {
  children?: ReactNode;
}
export interface TableCellProps {
  children?: ReactNode;
  align?: "left" | "center" | "right";
  colSpan?: number;
}

export interface BadgeProps {
  tone?: Tone;
  children: ReactNode;
}

export interface AlertProps {
  tone?: Tone;
  title?: ReactNode;
  children?: ReactNode;
}

export interface StackProps {
  gap?: Gap;
  children: ReactNode;
}

export interface InlineProps {
  gap?: Gap;
  align?: "start" | "center" | "end" | "between";
  wrap?: boolean;
  children: ReactNode;
}

export interface GridProps {
  cols?: 1 | 2 | 3 | 4;
  gap?: Gap;
  children: ReactNode;
}

export interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}

export interface TextProps {
  tone?: "default" | "muted" | "danger";
  size?: Size;
  weight?: "normal" | "medium" | "bold";
  mono?: boolean;
  children: ReactNode;
}

export interface EmptyStateProps {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
}

export interface Brand {
  name: string;
  tagline?: string;
  logoText: string;
  logoUrl?: string | null;
}

export interface NavItem {
  href: string;
  label: string;
  active?: boolean;
}

/**
 * Organization switcher (multi-tenant projects only). The form posts
 * `organizationId` to `action`, which verifies membership on the server.
 */
export interface OrganizationSwitcherProps {
  current: { id: string; name: string };
  /** Every organization the user is an active member of (including the current one). */
  options: { id: string; name: string }[];
  action: (formData: FormData) => void | Promise<void>;
}

export interface AppShellProps {
  brand: Brand;
  nav: NavItem[];
  /** The signed-in user, shown at the bottom of the sidebar. */
  user?: { name: string; detail?: string; badges?: string[] };
  /** Actions under the user (e.g. a logout form). */
  footer?: ReactNode;
  LinkComponent?: LinkComponent;
  /** Multi-tenant only: shows the active organization and a switcher. Omitted in single-tenant projects. */
  organization?: OrganizationSwitcherProps;
  children: ReactNode;
}

export interface AuthLayoutProps {
  brand: Brand;
  title: ReactNode;
  description?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}

export interface UiKit {
  ThemeProvider: ComponentType<ThemeProviderProps>;
  Button: ComponentType<ButtonProps>;
  LinkButton: ComponentType<LinkButtonProps>;
  TextLink: ComponentType<TextLinkProps>;
  Input: ComponentType<InputProps>;
  Textarea: ComponentType<TextareaProps>;
  Select: ComponentType<SelectProps>;
  Checkbox: ComponentType<CheckboxProps>;
  Field: ComponentType<FieldProps>;
  Fieldset: ComponentType<FieldsetProps>;
  Card: ComponentType<CardProps>;
  Table: ComponentType<TableProps>;
  THead: ComponentType<TablePartProps>;
  TBody: ComponentType<TablePartProps>;
  Tr: ComponentType<TablePartProps>;
  Th: ComponentType<TableCellProps>;
  Td: ComponentType<TableCellProps>;
  Badge: ComponentType<BadgeProps>;
  Alert: ComponentType<AlertProps>;
  Stack: ComponentType<StackProps>;
  Inline: ComponentType<InlineProps>;
  Grid: ComponentType<GridProps>;
  PageHeader: ComponentType<PageHeaderProps>;
  Text: ComponentType<TextProps>;
  EmptyState: ComponentType<EmptyStateProps>;
  AppShell: ComponentType<AppShellProps>;
  AuthLayout: ComponentType<AuthLayoutProps>;
  ColorModeToggle: ComponentType<ColorModeToggleProps>;
}
