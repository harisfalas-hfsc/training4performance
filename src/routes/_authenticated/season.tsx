import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { CalendarPlus, ChevronLeft, ChevronRight, Pencil, Plus, RotateCcw, Save, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { SectionTitle } from "@/components/perf-ui";
import { SelectField } from "@/components/pickers";
import { BudgetBar, Empty, NumberBox, TabBar, TagChip, TripleLine, fmt } from "@/components/sc-ui";
import { Button } from "@/components/ui/button";
import { fullName, gpsHistory, players, scPlan, today, useDataVersion, type Player } from "@/data/performance";
import {
  addMatch,
  applyWeekToCalendar,
  benchmarkFor,
  dayTarget,
  matchDates,
  removeMeso,
  removePhase,
  saveMeso,
  savePhase,
  setBenchmark,
  setDayTargetPct,
  setPlannedDayTag,
  setWeekBlueprint,
  squadBenchmark,
  tagForDate,
  weekSummary,
  type DayPlan,
} from "@/data/sc";
import {
  BLUEPRINTS,
  DAY_TAG_ORDER,
  DEFAULT_DAY_TARGETS,
  PHASE_KINDS,
  PLAN_TOLERANCE_PCT,
  WEEKDAYS,
  addDays,
  deviationPct,
  diffDays,
  parseMdTag,
  pctOfMatch,
  phaseKind,
  tagLabel,
  targetMetres,
  weekStart,
  type BenchmarkSource,
  type DayTag,
  type MesoBlock,
  type PhaseKind,
  type SeasonPhase,
} from "@/lib/periodization";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "week", label: "This week" },
  { id: "season", label: "Season & blocks" },
  { id: "match", label: "Match demands" },
] as const;
type TabId = (typeof TABS)[number]["id"];

export const Route = createFileRoute("/_authenticated/season")({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    ...(typeof search["tab"] === "string" ? { tab: search["tab"] as string } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Season Plan — T4P" },
      {
        name: "description",
        content:
          "Plan the season in phases and training blocks, lay a weekly blueprint around your matches and compare every session with each player's 90-minute match numbers.",
      },
      { property: "og:title", content: "Season Plan — T4P" },
      { property: "og:description", content: "Season phases, training blocks, weekly blueprints and match-day targets in one place." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SeasonPage,
});

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(`${iso}T12:00:00`));

function SeasonPage() {
  useDataVersion();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const tab: TabId = TABS.some((t) => t.id === search.tab) ? (search.tab as TabId) : "week";
  return (
    <AppShell title="Season plan" subtitle="Season → training block → week → day. Every level feeds the next.">
      <TabBar tabs={TABS} value={tab} onChange={(next) => void navigate({ to: ".", search: next === "week" ? {} : { tab: next } })} />
      {tab === "week" ? <WeekTab /> : tab === "season" ? <SeasonTab /> : <MatchTab />}
    </AppShell>
  );
}

/* ------------------------------------------------------------------ */
/* Week                                                                */
/* ------------------------------------------------------------------ */

const DAY_TAG_OPTIONS: DayTag[] = [...DAY_TAG_ORDER, "OFF"];

function WeekTab() {
  const [start, setStart] = useState(() => weekStart(today));
  const week = weekSummary(start);
  const [matchDate, setMatchDate] = useState(() => addDays(weekStart(today), 5));
  const [opponent, setOpponent] = useState("");
  const end = addDays(start, 6);
  const go = (days: number) => {
    const next = addDays(start, days);
    setStart(next);
    setMatchDate(addDays(next, 5));
  };

  return (
    <div className="space-y-4">
      <section className="panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" aria-label="Previous week" onClick={() => go(-7)}>
              <ChevronLeft className="size-4" />
            </Button>
            <div className="min-w-0 text-center">
              <p className="text-lg font-semibold uppercase tracking-wide">
                {shortDate(start)} – {shortDate(end)}
              </p>
              <p className="text-xs text-muted-foreground">
                {week.phase ? week.phase.name : "No season phase"}
                {week.block ? ` · ${week.block.name}` : ""}
              </p>
            </div>
            <Button variant="outline" size="icon" aria-label="Next week" onClick={() => go(7)}>
              <ChevronRight className="size-4" />
            </Button>
            {start !== weekStart(today) ? (
              <Button variant="ghost" size="sm" onClick={() => go(diffDays(start, weekStart(today)))}>
                This week
              </Button>
            ) : null}
          </div>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (matchDate < start || matchDate > end) {
                toast.error("Choose a date inside this week.");
                return;
              }
              if (!addMatch(matchDate, opponent)) {
                toast.error("Match not added", { description: "There is already a match on that day." });
                return;
              }
              setOpponent("");
            }}
          >
            <label className="field">
              <span className="field-label">Match day</span>
              <input type="date" className="control h-8 w-40" value={matchDate} min={start} max={end} onChange={(e) => setMatchDate(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Opponent</span>
              <input className="control h-8 w-40" value={opponent} onChange={(e) => setOpponent(e.target.value)} placeholder="Optional" />
            </label>
            <Button type="submit" size="sm" variant="outline">
              <Plus className="size-4" /> Add match
            </Button>
          </form>
        </div>

        <p className="eyebrow mt-4">Week plan — one tap</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {BLUEPRINTS.map((b) => {
            const active = week.blueprint === b.id;
            return (
              <button
                key={b.id}
                type="button"
                aria-pressed={active}
                onClick={() => setWeekBlueprint(start, active ? null : b.id)}
                className={cn(
                  "rounded-md border p-3 text-left",
                  active ? "border-primary bg-primary/10" : "border-border bg-surface-2 hover:border-primary/60",
                )}
              >
                <span className="block text-sm font-semibold">{b.name}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{b.description}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          {week.blueprint
            ? "Tap the selected plan again to remove it. Change any single day below."
            : "No plan chosen: days are counted automatically from the matches on your calendar."}
        </p>
      </section>

      <section className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        {week.days.map((d, i) => (
          <DayCard key={d.date} day={d} weekday={WEEKDAYS[i] ?? ""} planned={Boolean(week.blueprint)} />
        ))}
      </section>

      <section className="panel p-4">
        <SectionTitle
          title="Week budget per player"
          hint={
            week.budgetSource === "block" && week.block
              ? `From the training block “${week.block.name}”. Matches are not counted.`
              : "Sum of this week’s training-day targets. Matches are not counted."
          }
          right={
            <Button
              size="sm"
              onClick={() => {
                const result = applyWeekToCalendar(start);
                if (!result.created && !result.kept) {
                  toast("Nothing to add — this week has no training days planned yet.");
                  return;
                }
                toast.success(`${result.created} session${result.created === 1 ? "" : "s"} added to the calendar`, {
                  description: result.kept ? `${result.kept} day${result.kept === 1 ? "" : "s"} already had a session and were left as they are.` : undefined,
                });
              }}
            >
              <CalendarPlus className="size-4" /> Put this week on the calendar
            </Button>
          }
        />
        <div className="grid gap-4 md:grid-cols-3">
          <BudgetBar label="Total distance" done={week.actual.distance} budget={week.budget.distance} />
          <BudgetBar label="High-speed running" done={week.actual.hsr} budget={week.budget.hsr} />
          <BudgetBar label="Sprint" done={week.actual.sprint} budget={week.budget.sprint} />
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Done = squad average from GPS on {week.daysWithGps} training day{week.daysWithGps === 1 ? "" : "s"}.
          {week.designed.distance ? (
            <>
              {" "}
              Designed in the Training Designer so far: <TripleLine value={week.designed} />.
            </>
          ) : null}
        </p>
        {week.reviews.filter((r) => r.level !== "ok").length ? (
          <ul className="mt-3 space-y-2">
            {week.reviews
              .filter((r) => r.level !== "ok")
              .map((r) => (
                <li
                  key={r.date}
                  className={cn(
                    "rounded-md border px-3 py-2 text-sm",
                    r.level === "over" ? "border-warning/40 bg-warning/10" : "border-info/40 bg-info/10",
                  )}
                >
                  <span className="font-semibold">{shortDate(r.date)}: </span>
                  {r.text}
                </li>
              ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}

function DayCard({ day, weekday, planned }: { day: DayPlan; weekday: string; planned: boolean }) {
  // A session's own label always decides the day, so the picker is locked then.
  const fromSession = day.sessions.some((s) => parseMdTag(s.label) !== null) || day.tag === "MD";
  const dev = day.actual && day.targetM ? deviationPct(day.actual.distance, day.targetM.distance) : null;
  const devHsr = day.actual && day.targetM ? deviationPct(day.actual.hsr, day.targetM.hsr) : null;
  const off = (n: number | null) => n !== null && Math.abs(n) > PLAN_TOLERANCE_PCT;
  return (
    <article className={cn("panel flex flex-col gap-2 p-3", day.date === today && "border-primary")}>
      <header className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold uppercase tracking-wide">
          {weekday} <span className="font-normal text-muted-foreground">{shortDate(day.date)}</span>
        </span>
        <TagChip tag={day.tag} />
      </header>
      {planned && !fromSession ? (
        <select
          aria-label={`Day type for ${weekday} ${shortDate(day.date)}`}
          className="control h-8 text-xs"
          value={day.tag ?? "OFF"}
          onChange={(e) => setPlannedDayTag(day.date, e.target.value as DayTag)}
        >
          {DAY_TAG_OPTIONS.map((t) => (
            <option key={t} value={t}>
              {tagLabel(t)} — {DEFAULT_DAY_TARGETS[t].focus}
            </option>
          ))}
        </select>
      ) : null}
      <p className="text-xs font-medium leading-snug">{day.target ? day.target.focus : "Nothing planned"}</p>
      {day.targetM && day.tag !== "MD" ? (
        <dl className="space-y-0.5 text-xs tabular-nums">
          <Row label="Target" value={`${fmt(day.targetM.distance)} · ${fmt(day.targetM.hsr)} · ${fmt(day.targetM.sprint)}`} />
          {day.designed ? <Row label="Designed" value={`${fmt(day.designed.distance)} · ${fmt(day.designed.hsr)} · ${fmt(day.designed.sprint)}`} /> : null}
          {day.actual ? (
            <Row
              label="Done"
              value={`${fmt(day.actual.distance)} · ${fmt(day.actual.hsr)} · ${fmt(day.actual.sprint)}`}
              tone={off(dev) || off(devHsr) ? "warn" : "good"}
            />
          ) : null}
        </dl>
      ) : null}
      {day.sessions.length ? (
        <ul className="mt-auto space-y-1">
          {day.sessions.map((s) => (
            <li key={s.id}>
              <Link to="/training" search={{ date: s.date }} className="block truncate rounded border border-border px-1.5 py-1 text-xs hover:border-primary hover:text-primary">
                {s.title}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}

function Row({ label, value, tone }: { label: string; value: string; tone?: "good" | "warn" }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn(tone === "warn" && "font-semibold text-warning", tone === "good" && "text-success")}>{value}</dd>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Season and blocks                                                   */
/* ------------------------------------------------------------------ */

const emptyPhase = (): Omit<SeasonPhase, "id"> & { id?: string } => ({
  name: "",
  kind: "competition",
  from: today,
  to: addDays(today, 27),
});

const emptyBlock = (): Omit<MesoBlock, "id"> & { id?: string } => ({
  name: "",
  focus: "",
  from: weekStart(today),
  to: addDays(weekStart(today), 27),
  weekly: { distance: 0, hsr: 0, sprint: 0 },
});

function SeasonTab() {
  const [phase, setPhase] = useState<(Omit<SeasonPhase, "id"> & { id?: string }) | null>(null);
  const [block, setBlock] = useState<(Omit<MesoBlock, "id"> & { id?: string }) | null>(null);
  const phases = scPlan.phases;
  const blocks = scPlan.mesos;
  const bench = squadBenchmark();
  // A normal one-match week, as a starting point for a block's weekly budget.
  const typicalWeek = (["MD+1", "MD-4", "MD-3", "MD-2", "MD-1"] as const)
    .map((t) => targetMetres(dayTarget(t), bench))
    .reduce((a, b) => ({ distance: a.distance + b.distance, hsr: a.hsr + b.hsr, sprint: a.sprint + b.sprint }), { distance: 0, hsr: 0, sprint: 0 });

  const first = phases[0]?.from;
  const last = phases.reduce((a, p) => (p.to > a ? p.to : a), phases[0]?.to ?? "");
  const span = first && last ? Math.max(1, diffDays(first, last) + 1) : 0;

  return (
    <div className="space-y-4">
      <section className="panel p-4">
        <SectionTitle
          title="Season phases"
          hint="Off-season, pre-season, competition, congested fixtures, breaks and transition. The phase of the day is shown on the week plan and the briefing."
          right={
            !phase ? (
              <Button size="sm" onClick={() => setPhase(emptyPhase())}>
                <Plus className="size-4" /> Add phase
              </Button>
            ) : null
          }
        />
        {span && first ? (
          <div className="mb-4">
            <div className="relative flex h-8 overflow-hidden rounded-md border border-border" role="img" aria-label="Season timeline">
              {phases.map((p) => (
                <div
                  key={p.id}
                  title={`${p.name}: ${p.from} → ${p.to}`}
                  className="flex items-center justify-center overflow-hidden px-1 text-[0.65rem] font-semibold text-white"
                  style={{
                    position: "absolute",
                    top: 0,
                    bottom: 0,
                    left: `${(diffDays(first, p.from) / span) * 100}%`,
                    width: `${((diffDays(p.from, p.to) + 1) / span) * 100}%`,
                    background: phaseKind(p.kind).color,
                  }}
                >
                  <span className="truncate">{p.name}</span>
                </div>
              ))}
              {today >= first && today <= last ? (
                <div className="absolute inset-y-0 w-0.5 bg-foreground" style={{ left: `${(diffDays(first, today) / span) * 100}%` }} title="Today" />
              ) : null}
            </div>
            <div className="mt-1 flex justify-between text-xs text-muted-foreground">
              <span>{shortDate(first)}</span>
              <span>{shortDate(last)}</span>
            </div>
          </div>
        ) : null}

        {phase ? (
          <form
            className="mb-4 grid gap-3 rounded-md border border-border bg-surface-2 p-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_10rem_10rem_auto] lg:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              if (!phase.name.trim() || phase.to < phase.from) {
                toast.error("Give the phase a name and an end date after its start.");
                return;
              }
              if (savePhase({ ...phase, name: phase.name.trim() })) setPhase(null);
            }}
          >
            <label className="field">
              <span className="field-label">Name</span>
              <input className="control" value={phase.name} onChange={(e) => setPhase({ ...phase, name: e.target.value })} placeholder="e.g. Pre-season camp" />
            </label>
            <SelectField
              label="Type"
              value={phase.kind}
              onChange={(kind) => setPhase({ ...phase, kind: kind as PhaseKind })}
              options={PHASE_KINDS.map((k) => ({ value: k.id, label: k.label }))}
            />
            <label className="field">
              <span className="field-label">From</span>
              <input type="date" className="control" value={phase.from} onChange={(e) => setPhase({ ...phase, from: e.target.value })} />
            </label>
            <label className="field">
              <span className="field-label">To</span>
              <input type="date" className="control" value={phase.to} onChange={(e) => setPhase({ ...phase, to: e.target.value })} />
            </label>
            <div className="flex gap-2">
              <Button type="submit">
                <Save className="size-4" /> Save
              </Button>
              <Button type="button" variant="outline" size="icon" aria-label="Cancel" onClick={() => setPhase(null)}>
                <X className="size-4" />
              </Button>
            </div>
          </form>
        ) : null}

        {phases.length ? (
          <ul className="space-y-2">
            {phases.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="size-3 shrink-0 rounded-full" style={{ background: phaseKind(p.kind).color }} aria-hidden />
                  <span className="truncate font-semibold">{p.name}</span>
                  <span className="text-muted-foreground">
                    {phaseKind(p.kind).label} · {shortDate(p.from)} – {shortDate(p.to)} · {Math.round((diffDays(p.from, p.to) + 1) / 7)} wk
                  </span>
                </span>
                <span className="flex gap-1">
                  <Button variant="ghost" size="icon" aria-label={`Edit ${p.name}`} onClick={() => setPhase({ ...p })}>
                    <Pencil className="size-4" />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={`Delete ${p.name}`} onClick={() => removePhase(p.id)}>
                    <Trash2 className="size-4 text-destructive" />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        ) : !phase ? (
          <Empty>No phases yet. Add your pre-season, competition period and breaks.</Empty>
        ) : null}
      </section>

      <section className="panel p-4">
        <SectionTitle
          title="Training blocks"
          hint="A block of a few weeks with one main aim and a weekly running budget per player. The budget becomes the bar on each week of the block."
          right={
            !block ? (
              <Button size="sm" onClick={() => setBlock(emptyBlock())}>
                <Plus className="size-4" /> Add block
              </Button>
            ) : null
          }
        />
        {block ? (
          <form
            className="mb-4 space-y-3 rounded-md border border-border bg-surface-2 p-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!block.name.trim() || block.to < block.from) {
                toast.error("Give the block a name and an end date after its start.");
                return;
              }
              if (saveMeso({ ...block, name: block.name.trim(), focus: block.focus.trim() })) setBlock(null);
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_10rem_10rem]">
              <label className="field">
                <span className="field-label">Name</span>
                <input className="control" value={block.name} onChange={(e) => setBlock({ ...block, name: e.target.value })} placeholder="e.g. Block 2" />
              </label>
              <label className="field">
                <span className="field-label">Main aim</span>
                <input className="control" value={block.focus} onChange={(e) => setBlock({ ...block, focus: e.target.value })} placeholder="e.g. Build high-speed running" />
              </label>
              <label className="field">
                <span className="field-label">From</span>
                <input type="date" className="control" value={block.from} onChange={(e) => setBlock({ ...block, from: e.target.value })} />
              </label>
              <label className="field">
                <span className="field-label">To</span>
                <input type="date" className="control" value={block.to} onChange={(e) => setBlock({ ...block, to: e.target.value })} />
              </label>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              {(
                [
                  ["distance", "Distance / week (m)"],
                  ["hsr", "High-speed / week (m)"],
                  ["sprint", "Sprint / week (m)"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="field">
                  <span className="field-label">{label}</span>
                  <NumberBox
                    ariaLabel={label}
                    value={block.weekly[key] || null}
                    step={1}
                    className="w-32"
                    onSave={(v) => setBlock({ ...block, weekly: { ...block.weekly, [key]: v ?? 0 } })}
                  />
                </label>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={() => setBlock({ ...block, weekly: typicalWeek })}>
                Use a normal 1-match week ({fmt(typicalWeek.distance)} m)
              </Button>
              <span className="ml-auto flex gap-2">
                <Button type="submit">
                  <Save className="size-4" /> Save
                </Button>
                <Button type="button" variant="outline" size="icon" aria-label="Cancel" onClick={() => setBlock(null)}>
                  <X className="size-4" />
                </Button>
              </span>
            </div>
            <p className="text-xs text-muted-foreground">Leave the three numbers empty to use the sum of each week’s day targets instead.</p>
          </form>
        ) : null}
        {blocks.length ? (
          <ul className="space-y-2">
            {blocks.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm">
                <span className="min-w-0">
                  <span className="font-semibold">{b.name}</span>
                  {b.focus ? <span className="text-muted-foreground"> · {b.focus}</span> : null}
                  <span className="block text-xs text-muted-foreground">
                    {shortDate(b.from)} – {shortDate(b.to)}
                    {b.weekly.distance || b.weekly.hsr || b.weekly.sprint ? (
                      <>
                        {" "}
                        · per week: <TripleLine value={b.weekly} />
                      </>
                    ) : (
                      " · budget from the day targets"
                    )}
                  </span>
                </span>
                <span className="flex gap-1">
                  <Button variant="ghost" size="icon" aria-label={`Edit ${b.name}`} onClick={() => setBlock({ ...b, weekly: { ...b.weekly } })}>
                    <Pencil className="size-4" />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={`Delete ${b.name}`} onClick={() => removeMeso(b.id)}>
                    <Trash2 className="size-4 text-destructive" />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        ) : !block ? (
          <Empty>No training blocks yet.</Empty>
        ) : null}
      </section>

      <section className="panel p-4">
        <SectionTitle
          title="Day targets"
          hint="How much of a 90-minute match each type of day should reach. These drive the targets on the week plan and the briefing. Change them to your own model."
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                <th className="py-2 pr-2 font-medium">Day</th>
                <th className="px-2 font-medium">Aim</th>
                <th className="px-2 text-right font-medium">Distance %</th>
                <th className="px-2 text-right font-medium">High-speed %</th>
                <th className="px-2 text-right font-medium">Sprint %</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {DAY_TAG_ORDER.filter((t) => t !== "MD").map((tag) => {
                const t = dayTarget(tag);
                const changed = Boolean(scPlan.dayTargets[tag]);
                const save = (key: "distancePct" | "hsrPct" | "sprintPct", v: number | null) =>
                  setDayTargetPct(tag, { distancePct: t.distancePct, hsrPct: t.hsrPct, sprintPct: t.sprintPct, [key]: v ?? 0 });
                return (
                  <tr key={tag} className="border-b border-border/60">
                    <td className="py-1.5 pr-2">
                      <TagChip tag={tag} />
                    </td>
                    <td className="px-2 text-muted-foreground">{t.focus}</td>
                    {(["distancePct", "hsrPct", "sprintPct"] as const).map((key) => (
                      <td key={key} className="px-2 text-right">
                        <NumberBox ariaLabel={`${tagLabel(tag)} ${key}`} value={t[key]} step={1} className="ml-auto w-16" onSave={(v) => save(key, v)} />
                      </td>
                    ))}
                    <td className="pl-2 text-right">
                      {changed ? (
                        <Button variant="ghost" size="icon" aria-label={`Reset ${tagLabel(tag)}`} onClick={() => setDayTargetPct(tag, null)}>
                          <RotateCcw className="size-4" />
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Match demands                                                       */
/* ------------------------------------------------------------------ */

const SOURCE_LABEL: Record<BenchmarkSource, string> = {
  manual: "Set by you",
  matches: "His own matches",
  position: "Position average",
  reference: "Typical values",
};

function MatchTab() {
  const [editing, setEditing] = useState<string | null>(null);
  const dates = [...new Set(gpsHistory.map((g) => g.date))].sort().reverse();
  const [date, setDate] = useState<string>("");
  const active = date || dates[0] || "";
  const tag = active ? tagForDate(active) : null;
  const target = tag && tag !== "OFF" ? dayTarget(tag) : null;
  const rows = gpsHistory.filter((g) => g.date === active && g.minutes > 0);
  const matches = matchDates().length;

  return (
    <div className="space-y-4">
      <section className="panel p-4">
        <SectionTitle
          title="90-minute match numbers"
          hint={`What each player does in a full match — the 100% every training day is compared with. Taken from his own matches of 45+ minutes (scaled to 90, last five). Without match GPS, the position average or typical values are used until you set your own. Matches on your calendar: ${matches}.`}
        />
        {players.length === 0 ? (
          <Empty>Add your squad to see match numbers.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                  <th className="py-2 pr-2 font-medium">Player</th>
                  <th className="px-2 font-medium">From</th>
                  <th className="px-2 text-right font-medium">Distance (m)</th>
                  <th className="px-2 text-right font-medium">High-speed (m)</th>
                  <th className="px-2 text-right font-medium">Sprint (m)</th>
                  <th className="px-2 text-right font-medium">Top speed (km/h)</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {players.map((p) =>
                  editing === p.id ? (
                    <BenchmarkEditor key={p.id} player={p} onClose={() => setEditing(null)} />
                  ) : (
                    <BenchmarkRow key={p.id} player={p} onEdit={() => setEditing(p.id)} />
                  ),
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel p-4">
        <SectionTitle
          title="Session as a share of a match"
          hint="Every player’s GPS for one day, in metres and as a percentage of his own 90-minute match."
          right={
            dates.length ? (
              <SelectField
                label="Day"
                value={active}
                onChange={setDate}
                options={dates.slice(0, 120).map((d) => {
                  const t = tagForDate(d);
                  return { value: d, label: `${d}${t ? ` · ${tagLabel(t)}` : ""}` };
                })}
              />
            ) : null
          }
        />
        {!dates.length ? (
          <Empty>
            No GPS yet.{" "}
            <Link to="/gps" className="font-semibold text-primary underline">
              Import a GPS report
            </Link>
          </Empty>
        ) : (
          <>
            {target ? (
              <p className="mb-3 text-sm">
                <TagChip tag={tag} /> <span className="font-medium">{target.focus}</span>{" "}
                <span className="text-muted-foreground">
                  — target {target.distancePct}% distance · {target.hsrPct}% high-speed · {target.sprintPct}% sprint. Numbers more than {PLAN_TOLERANCE_PCT}% away from the target are highlighted.
                </span>
              </p>
            ) : null}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                    <th className="py-2 pr-2 font-medium">Player</th>
                    <th className="px-2 text-right font-medium">Min</th>
                    <th className="px-2 text-right font-medium">Distance</th>
                    <th className="px-2 text-right font-medium">High-speed</th>
                    <th className="px-2 text-right font-medium">Sprint</th>
                    <th className="px-2 text-right font-medium">Top speed</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const p = players.find((x) => x.id === r.playerId);
                    if (!p) return null;
                    const b = benchmarkFor(p);
                    return (
                      <tr key={r.playerId} className="border-b border-border/60">
                        <td className="py-1.5 pr-2 font-medium">{fullName(p)}</td>
                        <td className="px-2 text-right tabular-nums text-muted-foreground">{Math.round(r.minutes)}</td>
                        <PctCell value={r.distance} pct={pctOfMatch(r.distance, b.distance)} target={target && tag !== "MD" ? target.distancePct : null} />
                        <PctCell value={r.hsr} pct={pctOfMatch(r.hsr, b.hsr)} target={target && tag !== "MD" ? target.hsrPct : null} />
                        <PctCell value={r.sprint} pct={pctOfMatch(r.sprint, b.sprint)} target={target && tag !== "MD" ? target.sprintPct : null} />
                        <td className="px-2 text-right tabular-nums">
                          {r.maxSpeed ? r.maxSpeed.toFixed(1) : "—"}
                          <span className="ml-1 text-xs text-muted-foreground">{r.maxSpeed ? `${pctOfMatch(r.maxSpeed, b.maxSpeed)}%` : ""}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function PctCell({ value, pct, target }: { value: number; pct: number; target: number | null }) {
  const away = target !== null && target > 0 ? deviationPct(pct, target) : 0;
  const tone = away > PLAN_TOLERANCE_PCT ? "text-warning font-semibold" : away < -PLAN_TOLERANCE_PCT ? "text-info font-semibold" : "text-muted-foreground";
  return (
    <td className="px-2 text-right tabular-nums">
      {fmt(value)} m <span className={cn("ml-1 text-xs", tone)}>{pct}%</span>
    </td>
  );
}

function BenchmarkRow({ player, onEdit }: { player: Player; onEdit: () => void }) {
  const b = benchmarkFor(player);
  return (
    <tr className="border-b border-border/60">
      <td className="py-1.5 pr-2">
        <span className="font-medium">{fullName(player)}</span> <span className="text-xs text-muted-foreground">{player.position}</span>
      </td>
      <td className="px-2 text-xs text-muted-foreground">
        {SOURCE_LABEL[b.source]}
        {b.source === "matches" ? ` (${b.matches})` : ""}
      </td>
      <td className="px-2 text-right tabular-nums">{fmt(b.distance)}</td>
      <td className="px-2 text-right tabular-nums">{fmt(b.hsr)}</td>
      <td className="px-2 text-right tabular-nums">{fmt(b.sprint)}</td>
      <td className="px-2 text-right tabular-nums">{b.maxSpeed.toFixed(1)}</td>
      <td className="pl-2 text-right">
        <Button variant="ghost" size="icon" aria-label={`Edit match numbers of ${fullName(player)}`} onClick={onEdit}>
          <Pencil className="size-4" />
        </Button>
      </td>
    </tr>
  );
}

function BenchmarkEditor({ player, onClose }: { player: Player; onClose: () => void }) {
  const current = benchmarkFor(player);
  const [draft, setDraft] = useState({ distance: current.distance, hsr: current.hsr, sprint: current.sprint, maxSpeed: current.maxSpeed });
  const box = (key: keyof typeof draft, label: string, step: number) => (
    <td className="px-2 text-right">
      <NumberBox
        ariaLabel={`${label} of ${fullName(player)}`}
        value={draft[key]}
        step={step}
        className="ml-auto w-24"
        onSave={(v) => setDraft({ ...draft, [key]: v ?? 0 })}
      />
    </td>
  );
  return (
    <tr className="border-b border-border/60 bg-primary/5">
      <td className="py-1.5 pr-2 font-medium">{fullName(player)}</td>
      <td className="px-2">
        {scPlan.benchmarks[player.id] ? (
          <button
            type="button"
            className="text-xs font-semibold text-primary underline"
            onClick={() => {
              if (setBenchmark(player.id, null)) onClose();
            }}
          >
            Back to automatic
          </button>
        ) : null}
      </td>
      {box("distance", "Distance", 10)}
      {box("hsr", "High-speed", 5)}
      {box("sprint", "Sprint", 5)}
      {box("maxSpeed", "Top speed", 0.1)}
      <td className="pl-2 text-right">
        <span className="flex justify-end gap-1">
          <Button
            size="icon"
            aria-label="Save match numbers"
            onClick={() => {
              if (draft.distance <= 0 || draft.hsr <= 0) {
                toast.error("Distance and high-speed running must be above zero.");
                return;
              }
              if (setBenchmark(player.id, draft)) onClose();
            }}
          >
            <Save className="size-4" />
          </Button>
          <Button variant="outline" size="icon" aria-label="Cancel" onClick={onClose}>
            <X className="size-4" />
          </Button>
        </span>
      </td>
    </tr>
  );
}
