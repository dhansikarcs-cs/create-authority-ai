import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowUpRight } from "lucide-react";

export type Tone = "neutral" | "accent" | "success" | "warning" | "danger" | "info" | "muted";

const toneClasses: Record<Tone, string> = {
  neutral: "border-white/10 bg-white/[0.04] text-slate-300",
  accent: "border-cyan-300/25 bg-cyan-300/[0.08] text-cyan-100",
  success: "border-emerald-400/25 bg-emerald-400/[0.08] text-emerald-200",
  warning: "border-amber-400/25 bg-amber-400/[0.08] text-amber-200",
  danger: "border-rose-400/25 bg-rose-400/[0.08] text-rose-200",
  info: "border-sky-400/25 bg-sky-400/[0.08] text-sky-200",
  muted: "border-white/[0.06] bg-white/[0.02] text-slate-500",
};

export function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(" ");
}

export function Badge({
  tone = "neutral",
  children,
  className,
}: {
  tone?: Tone;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4",
        toneClasses[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Panel({
  children,
  className,
  as: Tag = "section",
}: {
  children: React.ReactNode;
  className?: string;
  as?: "section" | "div" | "article";
}) {
  return <Tag className={cx("panel", className)}>{children}</Tag>;
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col justify-between gap-4 border-b border-white/[0.06] pb-6 sm:flex-row sm:items-end">
      <div className="min-w-0">
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-white">{title}</h1>
        {description ? <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function StatCard({
  label,
  value,
  note,
  icon: Icon,
  href,
  tone = "neutral",
  badge,
}: {
  label: string;
  value: React.ReactNode;
  note?: string;
  icon?: LucideIcon;
  href?: string;
  tone?: Tone;
  badge?: string;
}) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          {Icon ? (
            <span className="flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.07] bg-white/[0.03]">
              <Icon className="h-3.5 w-3.5 text-slate-400" />
            </span>
          ) : null}
          <span className="text-xs text-slate-400">{label}</span>
        </div>
        {href ? <ArrowUpRight className="h-3.5 w-3.5 text-slate-600" /> : null}
      </div>
      <p className={cx("mt-4 text-3xl font-semibold tracking-tight", tone === "danger" ? "text-rose-200" : "text-white")}>
        {value}
      </p>
      <div className="mt-2 flex items-center gap-2">
        {badge ? <Badge tone={tone}>{badge}</Badge> : null}
        {note ? <p className="text-[11px] leading-4 text-slate-600">{note}</p> : null}
      </div>
    </>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="panel group block p-5 transition hover:border-white/[0.16] hover:bg-white/[0.02]"
      >
        {body}
      </Link>
    );
  }
  return <div className="panel p-5">{body}</div>;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  compact = false,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
  compact?: boolean;
}) {
  return (
    <div
      className={cx(
        "flex flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.09] text-center",
        compact ? "px-5 py-8" : "px-6 py-14",
      )}
    >
      {Icon ? <Icon className="h-5 w-5 text-slate-600" /> : null}
      <p className={cx("font-medium text-slate-300", Icon ? "mt-3" : "", "text-sm")}>{title}</p>
      {description ? <p className="mt-1.5 max-w-md text-xs leading-5 text-slate-600">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ProgressBar({ value, tone = "accent" }: { value: number; tone?: Tone }) {
  const barColor: Record<Tone, string> = {
    neutral: "bg-slate-500",
    accent: "bg-cyan-300",
    success: "bg-emerald-400",
    warning: "bg-amber-400",
    danger: "bg-rose-400",
    info: "bg-sky-400",
    muted: "bg-slate-700",
  };
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
      <div
        className={cx("h-full rounded-full transition-all", barColor[tone])}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}

export function SectionHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <h2 className="text-sm font-semibold text-white">{title}</h2>
        {description ? <p className="mt-1 text-xs text-slate-500">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export const thClass =
  "px-3 py-2.5 text-left text-[10px] font-medium uppercase tracking-[0.14em] text-slate-600 whitespace-nowrap";
export const tdClass = "px-3 py-3 text-sm text-slate-300 align-middle";
export const tableWrapClass = "overflow-x-auto";

export function DemoBadge() {
  return <Badge tone="warning">Demo data</Badge>;
}

/** A labelled budget meter that shows used vs. allowed with an honest remainder. */
export function Meter({
  label,
  used,
  limit,
  format = (value) => String(value),
}: {
  label: string;
  used: number;
  limit: number | null | undefined;
  format?: (value: number) => string;
}) {
  if (limit === null || limit === undefined) {
    return (
      <div>
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-slate-500">{label}</span>
          <span className="text-slate-600">No limit set</span>
        </div>
        <p className="mt-1 text-xs text-slate-400">{format(used)} used</p>
      </div>
    );
  }

  const ratio = limit > 0 ? used / limit : used > 0 ? 1 : 0;
  const pct = Math.max(0, Math.min(100, Math.round(ratio * 100)));
  const tone: Tone = pct >= 100 ? "danger" : pct >= 85 ? "warning" : pct >= 50 ? "info" : "success";

  return (
    <div>
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="text-slate-500">{label}</span>
        <span className="tabular-nums text-slate-400">
          {format(used)} <span className="text-slate-600">/ {format(limit)}</span>
        </span>
      </div>
      <div className="mt-1.5">
        <ProgressBar value={pct} tone={tone} />
      </div>
      <p className="mt-1 text-[10px] text-slate-600">
        {pct >= 100 ? "Budget exhausted" : `${format(Math.max(0, limit - used))} remaining`}
      </p>
    </div>
  );
}

export const statusTone: Record<string, Tone> = {
  active: "success",
  paused: "warning",
  revoked: "danger",
};

export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={statusTone[status] ?? "neutral"}>{humanizeText(status)}</Badge>;
}

export function humanizeText(value: string): string {
  return value.replace(/[_-]+/g, " ").replace(/\b\w/g, (match) => match.toUpperCase());
}
