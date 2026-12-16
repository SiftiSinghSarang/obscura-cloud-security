import React from "react";
import { AlertTriangle, Inbox, X } from "lucide-react";
import { cn } from "@/lib/utils";

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-border-subtle bg-bg-card text-text-primary shadow-editorial transition-shadow duration-200",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle px-6 py-4",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function CardTitle({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <h2 className={cn("font-serif text-lg font-semibold tracking-tight text-text-primary", className)}>
      {children}
    </h2>
  );
}

export function CardDescription({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <p className={cn("mt-0.5 text-xs text-text-secondary", className)}>{children}</p>;
}

export function CardContent({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={cn("p-6", className)}>{children}</div>;
}

export type BadgeVariant =
  | "neutral"
  | "accent"
  | "secondary"
  | "blush"
  | "critical"
  | "high"
  | "medium"
  | "low"
  | "secure";

const BADGE_STYLES: Record<BadgeVariant, string> = {
  neutral: "border-border-subtle bg-bg-elevated text-text-secondary",
  accent: "border-brand-burgundy/25 bg-brand-burgundy/10 text-brand-burgundy",
  secondary: "border-accent-lavender/60 bg-[#F2E8FA] text-[#6A2A88]",
  blush: "border-[#E5C5CC] bg-brand-blush text-brand-burgundy",
  critical: "border-[#EDBBC4] bg-[#FBE3E6] text-[#9F1D35]",
  high: "border-[#F7CCA9] bg-[#FDECE0] text-[#A84A12]",
  medium: "border-[#ECD69B] bg-[#FBF2DA] text-[#8B5E0B]",
  low: "border-[#DEC4F2] bg-[#F2E8FA] text-[#6A2A88]",
  secure: "border-[#BEDEC9] bg-[#E8F3EC] text-[#216944]",
};

export function Badge({
  variant = "neutral",
  className,
  children,
}: {
  variant?: BadgeVariant;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide",
        BADGE_STYLES[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
}

const BUTTON_STYLES = {
  primary:
    "bg-brand-burgundy text-white font-medium shadow-sm hover:bg-brand-plum active:scale-[0.99] disabled:opacity-45",
  secondary:
    "border border-border-subtle bg-bg-card text-text-primary hover:border-border-strong hover:bg-bg-elevated disabled:opacity-45",
  ghost:
    "text-text-secondary hover:bg-bg-blush/50 hover:text-text-primary disabled:opacity-45",
  danger:
    "border border-[#EDBBC4] bg-[#FBE3E6] text-[#9F1D35] hover:bg-[#F7D3D9] disabled:opacity-45",
};

export function Button({
  variant = "secondary",
  size = "md",
  className,
  ...props
}: ButtonProps) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-lg text-xs font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-purple/40",
        size === "sm" ? "px-3 py-1.5" : "px-4 py-2",
        BUTTON_STYLES[variant],
        className,
      )}
      {...props}
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn("animate-pulse rounded-lg bg-brand-blush/55", className)}
      aria-hidden="true"
    />
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border-strong bg-bg-secondary/55 px-6 py-12 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-border-subtle bg-bg-card text-brand-burgundy">
        <Inbox className="h-5 w-5" />
      </div>
      <h3 className="font-serif text-base font-semibold text-text-primary">{title}</h3>
      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-text-secondary">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorAlert({
  title = "Unable to load data",
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex items-start justify-between gap-4 rounded-xl border border-[#EDBBC4] bg-[#FBE3E6]/75 px-4 py-3.5 text-xs"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#9F1D35]" />
        <div>
          <p className="font-semibold text-[#350C28]">{title}</p>
          <p className="mt-0.5 text-[#795D70]">{message}</p>
        </div>
      </div>
      {onRetry && (
        <Button size="sm" variant="secondary" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  size = "md",
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  size?: "md" | "lg";
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-brand-plum/45 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={cn(
          "w-full rounded-2xl border border-border-subtle bg-bg-card shadow-plum",
          size === "lg" ? "max-w-2xl" : "max-w-md",
        )}
      >
        <div className="flex items-start justify-between border-b border-border-subtle px-6 py-4">
          <div>
            <h3 className="font-serif text-lg font-semibold text-text-primary">{title}</h3>
            {description && (
              <p className="mt-1 text-xs text-text-secondary">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-text-secondary hover:bg-bg-blush/60 hover:text-text-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}
