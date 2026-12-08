import type { Gap, GridProps, InlineProps, PageHeaderProps, StackProps, TextProps } from "@/wardstack/ui-contract";
import { cn } from "./cn";

const gaps: Record<Gap, string> = { xs: "gap-1", sm: "gap-2", md: "gap-4", lg: "gap-6" };

export function Stack({ gap = "md", children }: StackProps) {
  return <div className={cn("flex flex-col", gaps[gap])}>{children}</div>;
}

const justify = { start: "justify-start", center: "justify-center", end: "justify-end", between: "justify-between" } as const;

export function Inline({ gap = "sm", align = "start", wrap = true, children }: InlineProps) {
  return <div className={cn("flex items-center", gaps[gap], justify[align], wrap && "flex-wrap")}>{children}</div>;
}

const cols = { 1: "grid-cols-1", 2: "sm:grid-cols-2", 3: "sm:grid-cols-2 lg:grid-cols-3", 4: "sm:grid-cols-2 lg:grid-cols-4" } as const;

export function Grid({ cols: c = 2, gap = "md", children }: GridProps) {
  return <div className={cn("grid grid-cols-1", cols[c], gaps[gap])}>{children}</div>;
}

export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
        {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

const tones = { default: "text-slate-900", muted: "text-slate-500", danger: "text-red-600" } as const;
const textSizes = { sm: "text-sm", md: "text-base" } as const;
const weights = { normal: "font-normal", medium: "font-medium", bold: "font-semibold" } as const;

export function Text({ tone = "default", size = "sm", weight = "normal", mono, children }: TextProps) {
  return <span className={cn(tones[tone], textSizes[size], weights[weight], mono && "font-mono")}>{children}</span>;
}
