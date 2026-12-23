import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { BriefStatus, DayTag, LoadTriple } from "@/lib/periodization";
import { tagLabel } from "@/lib/periodization";

export const fmt = (n: number) => Math.round(n).toLocaleString("en-GB");

export function TabBar<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: ReadonlyArray<{ id: T; label: string; badge?: number }>;
  value: T;
  onChange: (tab: T) => void;
}) {
  return (
    <div role="tablist" className="mb-4 flex flex-wrap gap-2">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cn(
            "inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-semibold",
            value === t.id
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-card text-muted-foreground hover:text-foreground",
          )}
        >
          {t.label}
          {t.badge ? (
            <span
              className={cn(
                "rounded-full px-1.5 text-xs tabular-nums",
                value === t.id ? "bg-primary-foreground/20" : "bg-secondary text-foreground",
              )}
            >
              {t.badge}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

const STATUS_META: Record<BriefStatus, { label: string; dot: string; pill: string }> = {
  green: { label: "Full training", dot: "bg-success", pill: "border-success/40 bg-success/10 text-success" },
  amber: { label: "With restrictions", dot: "bg-warning", pill: "border-warning/40 bg-warning/10 text-warning" },
  red: { label: "Not in team training", dot: "bg-destructive", pill: "border-destructive/40 bg-destructive/10 text-destructive" },
};

export const statusLabel = (s: BriefStatus) => STATUS_META[s].label;

export function StatusPill({ status, children }: { status: BriefStatus; children?: ReactNode }) {
  const meta = STATUS_META[status];
  return (
    <span
      data-testid="status-pill"
      data-status={status}
      className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold", meta.pill)}
    >
      <span className={cn("size-2 rounded-full", meta.dot)} aria-hidden />
      {children ?? meta.label}
    </span>
  );
}

export function TagChip({ tag, className }: { tag: DayTag | null; className?: string }) {
  if (!tag) return <span className={cn("text-xs text-muted-foreground", className)}>—</span>;
  const tone =
    tag === "MD"
      ? "border-primary bg-primary text-primary-foreground"
      : tag === "OFF"
        ? "border-border bg-secondary text-muted-foreground"
        : "border-primary/40 bg-primary/10 text-primary";
  return (
    <span className={cn("inline-flex whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[0.7rem] font-bold tracking-wide", tone, className)}>
      {tagLabel(tag)}
    </span>
  );
}

/** Distance · high-speed · sprint on one line. */
export function TripleLine({ value, className }: { value: LoadTriple; className?: string }) {
  return (
    <span className={cn("tabular-nums", className)}>
      {fmt(value.distance)} m · {fmt(value.hsr)} m fast · {fmt(value.sprint)} m sprint
    </span>
  );
}

/** Number box that saves when the coach leaves it or presses Enter. */
export function NumberBox({
  value,
  onSave,
  ariaLabel,
  step = "any",
  min = 0,
  className,
  placeholder,
}: {
  value: number | null;
  onSave: (value: number | null) => void;
  ariaLabel: string;
  step?: number | "any";
  min?: number;
  className?: string;
  placeholder?: string;
}) {
  const [text, setText] = useState(value === null ? "" : String(value));
  useEffect(() => setText(value === null ? "" : String(value)), [value]);
  const commit = () => {
    const trimmed = text.trim();
    const next = trimmed === "" ? null : Number(trimmed);
    if (next !== null && (!Number.isFinite(next) || next < min)) {
      setText(value === null ? "" : String(value));
      return;
    }
    if (next !== value) onSave(next);
  };
  return (
    <input
      type="number"
      inputMode="decimal"
      step={step}
      min={min}
      aria-label={ariaLabel}
      placeholder={placeholder}
      className={cn("control h-8 w-20 text-right tabular-nums", className)}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
    />
  );
}

/** Text box that saves when the coach leaves it. */
export function TextBox({
  value,
  onSave,
  ariaLabel,
  placeholder,
  multiline,
  className,
}: {
  value: string;
  onSave: (value: string) => void;
  ariaLabel: string;
  placeholder?: string;
  multiline?: boolean;
  className?: string;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = () => {
    if (text !== value) onSave(text);
  };
  return multiline ? (
    <textarea
      aria-label={ariaLabel}
      placeholder={placeholder}
      className={cn("control min-h-16", className)}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
    />
  ) : (
    <input
      aria-label={ariaLabel}
      placeholder={placeholder}
      className={cn("control", className)}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
    />
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-md border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{children}</p>;
}

/** Progress of what was done against a budget. */
export function BudgetBar({ label, done, budget, unit = "m" }: { label: string; done: number; budget: number; unit?: string }) {
  const pct = budget > 0 ? Math.round((done / budget) * 100) : 0;
  const tone = pct > 120 ? "bg-destructive" : pct > 100 ? "bg-warning" : "bg-primary";
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums text-muted-foreground">
          {fmt(done)} / {fmt(budget)} {unit} · <span className="font-semibold text-foreground">{pct}%</span>
        </span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-secondary" role="img" aria-label={`${label}: ${pct}% of the week's budget`}>
        <div className={cn("h-full rounded-full", tone)} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
    </div>
  );
}
