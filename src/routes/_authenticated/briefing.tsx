import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowUpRight, Check, ChevronLeft, ChevronRight, FileDown, Plus, Printer, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { MetricCard, SectionTitle } from "@/components/perf-ui";
import { MultiSelectField, SelectField } from "@/components/pickers";
import { Empty, NumberBox, StatusPill, TabBar, TagChip, TextBox, TripleLine, fmt, statusLabel } from "@/components/sc-ui";
import { Button } from "@/components/ui/button";
import { fullName, players, scPlan, team, today, useDataVersion } from "@/data/performance";
import { useTestVersion } from "@/data/testing";
import { useWellnessVersion } from "@/data/wellness";
import { loadAlertSettings } from "@/data/alerts-config";
import {
  GYM_FOCUSES,
  SCREEN_TESTS,
  briefingRows,
  dayPlan,
  gymGroups,
  jumpRow,
  latestReview,
  logGym,
  openRtpCases,
  removeGym,
  rtpRunning,
  saveJump,
  saveScreen,
  screenValue,
  setBriefNote,
  setBriefOverride,
  setRtpRestriction,
  setRtpStage,
  startRtpCase,
  toggleRtpCheck,
  type BriefRow,
  type RtpCase,
} from "@/data/sc";
import { RTP_CLEARED, RTP_FLOW, coveringRange, rtpStage, tagLabel, type BriefStatus } from "@/lib/periodization";
import { exportReport, printReportSheet, type ReportPayload } from "@/lib/report-export";
import { guardDemo } from "@/lib/access";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "today", label: "Briefing" },
  { id: "readiness", label: "Morning check & gym" },
  { id: "rtp", label: "Return to play" },
] as const;
type TabId = (typeof TABS)[number]["id"];

export const Route = createFileRoute("/_authenticated/briefing")({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => ({
    ...(typeof search["tab"] === "string" ? { tab: search["tab"] as string } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Daily Briefing — T4P" },
      {
        name: "description",
        content:
          "One morning screen for the staff: who trains fully, who is restricted, who is out, and what today's session should look like.",
      },
      { property: "og:title", content: "Daily Briefing — T4P" },
      { property: "og:description", content: "Player availability and today's session rules on one page for the head coach." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: BriefingPage,
});

const longDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" }).format(new Date(`${iso}T12:00:00`));

function BriefingPage() {
  useDataVersion();
  useTestVersion();
  useWellnessVersion();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const tab: TabId = TABS.some((t) => t.id === search.tab) ? (search.tab as TabId) : "today";
  const cases = openRtpCases();

  return (
    <AppShell title="Daily briefing" subtitle={longDate(today)}>
      <TabBar
        tabs={TABS.map((t) => (t.id === "rtp" && cases.length ? { ...t, badge: cases.length } : t))}
        value={tab}
        onChange={(next) => void navigate({ to: ".", search: next === "today" ? {} : { tab: next } })}
      />
      {players.length === 0 ? (
        <Empty>
          Add your squad first — the briefing is built from your players.{" "}
          <Link to="/team" className="font-semibold text-primary underline">
            Go to Team & players
          </Link>
        </Empty>
      ) : tab === "today" ? (
        <TodayTab />
      ) : tab === "readiness" ? (
        <ReadinessTab />
      ) : (
        <RtpTab cases={cases} />
      )}
    </AppShell>
  );
}

/* ------------------------------------------------------------------ */
/* Briefing                                                            */
/* ------------------------------------------------------------------ */

const STATUS_OPTIONS: Array<{ value: "auto" | BriefStatus; label: string }> = [
  { value: "auto", label: "Automatic" },
  { value: "green", label: "Full training" },
  { value: "amber", label: "With restrictions" },
  { value: "red", label: "Not in team training" },
];

function TodayTab() {
  const rows = briefingRows();
  const plan = dayPlan(today);
  const review = latestReview(today);
  const phase = coveringRange(scPlan.phases, today);
  const block = coveringRange(scPlan.mesos, today);
  const note = scPlan.briefingNotes[today] ?? "";
  const count = (s: BriefStatus) => rows.filter((r) => r.status === s).length;

  const payload = ((): ReportPayload => {
    const rules = plan.target && plan.tag !== "OFF" ? plan.target.rules : [];
    return {
      title: "Morning briefing",
      club: team.club || team.name || "T4P",
      subtitle: `${longDate(today)}${plan.tag ? ` · ${tagLabel(plan.tag)}` : ""}${plan.target ? ` · ${plan.target.focus}` : ""}`,
      headline: [
        { label: "Full training", value: String(rows.filter((r) => r.status === "green").length) },
        { label: "With restrictions", value: String(rows.filter((r) => r.status === "amber").length) },
        { label: "Not in team training", value: String(rows.filter((r) => r.status === "red").length) },
        ...(plan.target && plan.tag !== "OFF"
          ? [
              { label: "Pitch size", value: plan.target.area },
              { label: "Max time", value: `${plan.target.maxMinutes} min` },
            ]
          : []),
      ],
      columns: ["No.", "Player", "Status", "Today"],
      rows: rows.map((r) => [r.player.number, fullName(r.player), statusLabel(r.status), r.restriction]),
      observations: [
        ...rules,
        ...(plan.targetM ? [`Team target per player: ${fmt(plan.targetM.distance)} m total, ${fmt(plan.targetM.hsr)} m high-speed, ${fmt(plan.targetM.sprint)} m sprint.`] : []),
        ...(review && review.level !== "ok" ? [review.text] : []),
        ...(note.trim() ? [`Note: ${note.trim()}`] : []),
      ],
    };
  })();

  return (
    <div className="space-y-4">
      <section className="panel p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow">
              Today’s session
              {phase ? ` · ${phase.name}` : ""}
              {block ? ` · ${block.name}` : ""}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <TagChip tag={plan.tag} className="text-sm" />
              <h2 className="text-xl font-semibold uppercase tracking-wide">
                {plan.target ? plan.target.focus : "No session planned"}
              </h2>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (guardDemo("Printing the briefing")) printReportSheet(payload);
              }}
            >
              <Printer className="size-4" /> Print
            </Button>
            <Button size="sm" onClick={() => toast(exportReport("PDF", payload))}>
              <FileDown className="size-4" /> PDF for the head coach
            </Button>
          </div>
        </div>

        {plan.target && plan.tag && plan.tag !== "OFF" ? (
          <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div>
              <p className="eyebrow mb-1">For the head coach</p>
              <ul className="space-y-1.5 text-sm">
                {plan.target.rules.map((rule) => (
                  <li key={rule} className="flex gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
                <Fact label="Pitch size" value={plan.target.area} />
                <Fact label="Games" value={plan.target.bouts} />
                <Fact label="Max time" value={`${plan.target.maxMinutes} min`} />
              </dl>
            </div>
            <div>
              <p className="eyebrow mb-1">Running per player (team average)</p>
              <div className="space-y-1.5 text-sm">
                {plan.targetM ? (
                  <Line label="Target">
                    <TripleLine value={plan.targetM} />
                    <span className="block text-xs text-muted-foreground">
                      {plan.target.distancePct}% · {plan.target.hsrPct}% · {plan.target.sprintPct}% of a match
                    </span>
                  </Line>
                ) : null}
                <Line label="Designed">
                  {plan.designed ? (
                    <TripleLine value={plan.designed} />
                  ) : (
                    <span className="text-muted-foreground">Add pitch sizes to today’s drills to see the estimate.</span>
                  )}
                </Line>
                <Line label="Done">
                  {plan.actual ? <TripleLine value={plan.actual} /> : <span className="text-muted-foreground">GPS not uploaded yet.</span>}
                </Line>
              </div>
              <Link
                to="/training"
                search={plan.sessions.length ? { date: today } : {}}
                className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
              >
                {plan.sessions.length ? "Open today’s training" : "Create today’s training"} <ArrowUpRight className="size-4" />
              </Link>
            </div>
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">
            {plan.tag === "OFF"
              ? "Day off in this week’s plan."
              : "Add a match or choose a week plan in Season plan and today’s targets appear here."}{" "}
            <Link to="/season" className="font-semibold text-primary underline">
              Open Season plan
            </Link>
          </p>
        )}

        {review && review.level !== "ok" ? (
          <p
            className={cn(
              "mt-4 rounded-md border px-3 py-2 text-sm",
              review.level === "over" ? "border-warning/40 bg-warning/10" : "border-info/40 bg-info/10",
            )}
          >
            <span className="font-semibold">{review.date === today ? "Today" : longDate(review.date)}: </span>
            {review.text}
          </p>
        ) : null}
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        <MetricCard label="Full training" value={count("green")} tone="good" />
        <MetricCard label="With restrictions" value={count("amber")} tone={count("amber") ? "warn" : "default"} />
        <MetricCard label="Not in team training" value={count("red")} tone={count("red") ? "bad" : "default"} />
      </section>

      <section className="panel p-4">
        <SectionTitle
          title="Who can train"
          hint="Built from availability, return to play, this morning’s wellness, workload and the morning check. Change a status or write your own instruction — it goes on the head coach’s sheet."
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                <th className="py-2 pr-2 font-medium">Player</th>
                <th className="px-2 font-medium">Status</th>
                <th className="px-2 font-medium">Today</th>
                <th className="px-2 font-medium">Change status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <BriefLine key={row.player.id} row={row} />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel p-4">
        <SectionTitle title="Note for the head coach" hint="Printed at the bottom of the sheet." />
        <TextBox
          multiline
          ariaLabel="Note for the head coach"
          placeholder="e.g. Keep the 11v11 to two halves of 8 minutes."
          value={note}
          onSave={(text) => setBriefNote(text)}
        />
      </section>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border bg-surface-2 p-2">
      <dt className="eyebrow">{label}</dt>
      <dd className="mt-0.5 font-medium leading-snug">{value}</dd>
    </div>
  );
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2 border-b border-border/60 pb-1.5">
      <span className="eyebrow pt-0.5">{label}</span>
      <span className="min-w-0">{children}</span>
    </div>
  );
}

function BriefLine({ row }: { row: BriefRow }) {
  const selected = row.override?.status ?? "auto";
  return (
    <tr className="border-b border-border/60 align-top">
      <td className="py-2 pr-2">
        <Link to="/players/$id" params={{ id: row.player.id }} className="font-medium hover:text-primary">
          {fullName(row.player)}
        </Link>
        <span className="block text-xs text-muted-foreground">
          #{row.player.number} · {row.player.position}
        </span>
      </td>
      <td className="px-2 py-2">
        <StatusPill status={row.status} />
        {row.reasons.length ? <span className="mt-1 block max-w-56 text-xs text-muted-foreground">{row.reasons.join(" · ")}</span> : null}
      </td>
      <td className="px-2 py-2">
        <p className="mb-1 max-w-md text-sm leading-snug">{row.restriction}</p>
        <TextBox
          ariaLabel={`Instruction for ${fullName(row.player)}`}
          value={row.override?.note ?? ""}
          placeholder="Write your own instruction (optional)"
          className="h-8 min-w-56 text-xs"
          onSave={(note) =>
            setBriefOverride(row.player.id, {
              ...(row.override?.status ? { status: row.override.status } : {}),
              ...(note.trim() ? { note } : {}),
            })
          }
        />
      </td>
      <td className="px-2 py-2">
        <select
          aria-label={`Status of ${fullName(row.player)}`}
          className="control h-8 w-44"
          value={selected}
          onChange={(e) => {
            const value = e.target.value as "auto" | BriefStatus;
            if (value === "green" && row.locked) {
              toast.error("He cannot be set to full training", {
                description: "He is injured, ill or still in return to play. Move him forward in Return to play first.",
              });
              return;
            }
            setBriefOverride(row.player.id, {
              ...(value === "auto" ? {} : { status: value }),
              ...(row.override?.note ? { note: row.override.note } : {}),
            });
          }}
        >
          {STATUS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </td>
    </tr>
  );
}

/* ------------------------------------------------------------------ */
/* Morning check and gym                                               */
/* ------------------------------------------------------------------ */

function ReadinessTab() {
  const limit = loadAlertSettings().thresholds.cmjDropPct;
  const [focus, setFocus] = useState<string>(GYM_FOCUSES[0]);
  const [minutes, setMinutes] = useState<number | null>(20);
  const [rpe, setRpe] = useState<number | null>(5);
  const [who, setWho] = useState<string[]>([]);
  const gym = gymGroups(today);
  const training = players.filter((p) => p.availability === "available" || p.availability === "partial");

  return (
    <div className="space-y-4">
      <section className="panel p-4">
        <SectionTitle
          title="Morning check"
          hint={`Type today’s jump (CMJ, cm) and the two comfort checks. A jump more than ${limit}% under the player’s own baseline, or a comfort score of 2 or less, puts him on the briefing with a restriction. Results are saved with his fitness tests.`}
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                <th className="py-2 pr-2 font-medium">Player</th>
                <th className="px-2 text-right font-medium">Baseline</th>
                <th className="px-2 text-right font-medium">Jump today</th>
                <th className="px-2 text-right font-medium">Change</th>
                {SCREEN_TESTS.map((t) => (
                  <th key={t.id} className="px-2 font-medium">
                    {t.label} (1–5)
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {players.map((p) => {
                const jump = jumpRow(p.id, today);
                return (
                  <tr key={p.id} className="border-b border-border/60">
                    <td className="py-1.5 pr-2 font-medium">{fullName(p)}</td>
                    <td className="px-2 text-right tabular-nums text-muted-foreground">
                      {jump.baseline !== null ? `${jump.baseline} cm` : "—"}
                    </td>
                    <td className="px-2 text-right">
                      <NumberBox
                        ariaLabel={`Jump today for ${fullName(p)}`}
                        value={jump.value}
                        step={0.1}
                        className="ml-auto"
                        onSave={(value) => {
                          if (value !== null && value > 0) saveJump(p.id, value, today);
                        }}
                      />
                    </td>
                    <td
                      className={cn(
                        "px-2 text-right tabular-nums",
                        jump.flagged ? "font-semibold text-destructive" : "text-muted-foreground",
                      )}
                    >
                      {jump.changePct !== null ? `${jump.changePct > 0 ? "+" : ""}${jump.changePct}%` : "—"}
                    </td>
                    {SCREEN_TESTS.map((t) => {
                      const value = screenValue(p.id, t.id, today);
                      return (
                        <td key={t.id} className="px-2">
                          <select
                            aria-label={`${t.label} comfort for ${fullName(p)}`}
                            className={cn("control h-8 w-20", value !== null && value <= 2 && "border-destructive text-destructive")}
                            value={value ?? ""}
                            onChange={(e) => {
                              if (e.target.value) saveScreen(p.id, t.id, Number(e.target.value), today);
                            }}
                          >
                            <option value="">—</option>
                            {[1, 2, 3, 4, 5].map((n) => (
                              <option key={n} value={n}>
                                {n}
                              </option>
                            ))}
                          </select>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Comfort: 1 = painful or very tight · 5 = no problem.</p>
      </section>

      <section className="panel p-4">
        <SectionTitle
          title="Gym today"
          hint="Log the activation or strength work done around the pitch session. It is added to each player’s training load (minutes × effort), the same way as every other session without GPS."
        />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.2fr)_6rem_6rem_minmax(0,1.4fr)_auto] lg:items-end">
          <SelectField label="Focus" value={focus} onChange={setFocus} options={GYM_FOCUSES.map((f) => ({ value: f, label: f }))} />
          <label className="field">
            <span className="field-label">Minutes</span>
            <NumberBox ariaLabel="Gym minutes" value={minutes} onSave={setMinutes} step={1} className="w-full" />
          </label>
          <label className="field">
            <span className="field-label">Effort (0–10)</span>
            <NumberBox ariaLabel="Gym effort" value={rpe} onSave={setRpe} step={0.5} className="w-full" />
          </label>
          <MultiSelectField
            label="Who"
            values={who}
            onChange={setWho}
            placeholder={`Everyone training (${training.length})`}
            options={players.map((p) => ({ value: p.id, label: fullName(p) }))}
          />
          <Button
            onClick={() => {
              const ids = who.length ? who : training.map((p) => p.id);
              if (!ids.length || !minutes || rpe === null || rpe > 10) {
                toast.error("Check the minutes, the effort (0–10) and the players.");
                return;
              }
              logGym(today, focus, ids, rpe, minutes);
              setWho([]);
            }}
          >
            <Plus className="size-4" /> Log gym
          </Button>
        </div>
        {gym.length ? (
          <ul className="mt-4 space-y-2">
            {gym.map((g) => (
              <li key={g.block} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface-2 px-3 py-2 text-sm">
                <span>
                  <span className="font-semibold">{g.focus}</span> · {g.minutes} min · effort {g.rpe} · {g.playerIds.length} players ·{" "}
                  <span className="text-muted-foreground">{fmt(g.minutes * g.rpe)} AU each</span>
                </span>
                <button
                  type="button"
                  onClick={() => removeGym(today, g.block)}
                  className="inline-flex items-center gap-1 text-xs text-destructive hover:underline"
                >
                  <Trash2 className="size-3.5" /> Remove
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Return to play                                                      */
/* ------------------------------------------------------------------ */

function RtpTab({ cases }: { cases: RtpCase[] }) {
  const [playerId, setPlayerId] = useState("");
  const [area, setArea] = useState("");
  const [from, setFrom] = useState(today);
  const [notes, setNotes] = useState("");
  const free = players.filter((p) => !cases.some((c) => c.player.id === p.id));

  return (
    <div className="space-y-4">
      <section className="panel p-4">
        <SectionTitle
          title="New injury"
          hint="Starts the player in medical care. His profile, the squad list and the briefing follow automatically."
        />
        <form
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1.2fr)_10rem_minmax(0,1.4fr)_auto] lg:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            if (!playerId || !area.trim()) {
              toast.error("Choose the player and write the injury.");
              return;
            }
            if (!startRtpCase(playerId, area.trim(), from, notes.trim())) {
              toast.error("Not saved", { description: "This player already has a record starting on that date." });
              return;
            }
            setPlayerId("");
            setArea("");
            setNotes("");
          }}
        >
          <SelectField
            label="Player"
            value={playerId}
            onChange={setPlayerId}
            options={[{ value: "", label: "Choose…" }, ...free.map((p) => ({ value: p.id, label: fullName(p) }))]}
          />
          <label className="field">
            <span className="field-label">Injury</span>
            <input className="control" value={area} onChange={(e) => setArea(e.target.value)} placeholder="e.g. Hamstring, right" />
          </label>
          <label className="field">
            <span className="field-label">Date</span>
            <input type="date" className="control" value={from} max={today} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Notes</span>
            <input className="control" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
          <Button type="submit">
            <Plus className="size-4" /> Start
          </Button>
        </form>
      </section>

      {cases.length === 0 ? (
        <Empty>No player is in return to play.</Empty>
      ) : (
        cases.map((c) => <RtpCard key={`${c.player.id}-${c.event.from}`} c={c} />)
      )}
    </div>
  );
}

function RtpCard({ c }: { c: RtpCase }) {
  const stage = rtpStage(c.stageIndex);
  const next = rtpStage(c.stageIndex + 1);
  const running = rtpRunning(c.player);
  const custom = c.detail.restrictions[String(c.stageIndex)] ?? "";
  const done = stage.criteria.filter((_, i) => c.detail.checks.includes(`${c.stageIndex}:${i}`)).length;
  const move = (index: number) => {
    if (!setRtpStage(c.player.id, c.event.from, index)) return;
    toast.success(index >= RTP_CLEARED ? `${fullName(c.player)} is cleared for matches.` : `${fullName(c.player)} moved to ${rtpStage(index).short}.`);
  };

  return (
    <section className="panel p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link to="/players/$id" params={{ id: c.player.id }} className="text-lg font-semibold uppercase tracking-wide hover:text-primary">
            {fullName(c.player)}
          </Link>
          <p className="text-sm text-muted-foreground">
            {c.event.area} · out since {c.event.from} · {c.daysOut} days
          </p>
        </div>
        <StatusPill status={stage.status}>{stage.short}</StatusPill>
      </div>

      <ol className="mt-3 flex flex-wrap gap-1.5" aria-label="Return-to-play stages">
        {RTP_FLOW.map((s) => (
          <li
            key={s.key}
            className={cn(
              "rounded-md border px-2 py-1 text-xs font-semibold",
              s.index < c.stageIndex && "border-success/40 bg-success/10 text-success",
              s.index === c.stageIndex && "border-primary bg-primary text-primary-foreground",
              s.index > c.stageIndex && "border-border text-muted-foreground",
            )}
          >
            {s.short}
            {c.detail.reached[String(s.index)] ? <span className="ml-1 font-normal opacity-80">{c.detail.reached[String(s.index)]?.slice(5)}</span> : null}
          </li>
        ))}
      </ol>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div>
          <p className="eyebrow">{stage.name}</p>
          <label className="field mt-2">
            <span className="field-label">What he may do today (shown on the briefing)</span>
            <TextBox
              multiline
              ariaLabel={`Restriction for ${fullName(c.player)}`}
              value={custom}
              placeholder={stage.restriction}
              onSave={(text) => setRtpRestriction(c.player.id, c.event.from, c.stageIndex, text)}
            />
          </label>
          {c.stageIndex >= 2 ? (
            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <Fact
                label="Top speed, last 14 days"
                value={running.topSpeed ? `${running.topSpeed} km/h · ${running.speedPct}% of his best` : "No GPS yet"}
              />
              <Fact
                label="High-speed running, last 7 days"
                value={running.hsr7 ? `${fmt(running.hsr7)} m · ${running.hsrPct}% of a match` : "No GPS yet"}
              />
            </dl>
          ) : null}
        </div>
        <div>
          <p className="eyebrow">
            Before moving on ({done}/{stage.criteria.length})
          </p>
          <ul className="mt-2 space-y-1.5">
            {stage.criteria.map((text, i) => {
              const key = `${c.stageIndex}:${i}`;
              return (
                <li key={key}>
                  <label className="flex cursor-pointer items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 accent-[var(--color-primary)]"
                      checked={c.detail.checks.includes(key)}
                      onChange={() => toggleRtpCheck(c.player.id, c.event.from, key)}
                    />
                    <span>{text}</span>
                  </label>
                </li>
              );
            })}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={() => move(c.stageIndex + 1)}>
              {next.index >= RTP_CLEARED ? "Clear for matches" : `Move to ${next.short}`} <ChevronRight className="size-4" />
            </Button>
            {c.stageIndex > 0 ? (
              <Button variant="outline" onClick={() => move(c.stageIndex - 1)}>
                <ChevronLeft className="size-4" /> Back one stage
              </Button>
            ) : null}
          </div>
          {done < stage.criteria.length ? (
            <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
              <Undo2 className="size-3.5" aria-hidden /> You can move him on before every box is ticked — the decision stays with the staff.
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
