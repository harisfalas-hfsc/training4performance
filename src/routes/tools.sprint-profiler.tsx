import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Play, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import { MarketingPage } from "@/components/marketing";
import { MethodologyButton } from "@/components/methodology-dialog";
import {
  EXAMPLE_SPRINT_INPUT,
  calculateSprintProfile,
  type SprintProfileResult,
  type SprintSplit,
  type SprintTestInput,
} from "@/lib/sprint-fv";
import { activateDemo } from "@/lib/demo";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/tools/sprint-profiler")({
  head: () => ({
    meta: [
      { title: "Free Force–Velocity Sprint Profiling Tool | T4P" },
      {
        name: "description",
        content:
          "Free horizontal Force–Velocity–Power sprint profiling calculator based on Morin & Samozino (2016). Enter 4–6 timing gate splits to compute F0, V0, Pmax, and coaching focus.",
      },
      { property: "og:title", content: "Free Force–Velocity Sprint Profiling Tool | T4P" },
      {
        property: "og:description",
        content:
          "Analyse maximal sprint split times, visualise force–velocity balance, and get actionable football acceleration coaching focus.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PublicSprintProfilerPage,
});

const STORAGE_KEY = "t4p.public.sprintAssessments";

interface SavedAssessment {
  id: string;
  athlete: string;
  date: string;
  f0: number;
  v0: number;
  pmax: number;
  fvBalancePct: number;
  goalDistanceM: 10 | 20 | 30;
}

const GATE_PRESETS: Record<"20m" | "30m" | "40m", SprintSplit[]> = {
  "20m": [
    { distanceM: 5, timeS: 0 },
    { distanceM: 10, timeS: 0 },
    { distanceM: 15, timeS: 0 },
    { distanceM: 20, timeS: 0 },
  ],
  "30m": [
    { distanceM: 5, timeS: 0 },
    { distanceM: 10, timeS: 0 },
    { distanceM: 15, timeS: 0 },
    { distanceM: 20, timeS: 0 },
    { distanceM: 25, timeS: 0 },
    { distanceM: 30, timeS: 0 },
  ],
  "40m": [
    { distanceM: 5, timeS: 0 },
    { distanceM: 10, timeS: 0 },
    { distanceM: 20, timeS: 0 },
    { distanceM: 30, timeS: 0 },
    { distanceM: 40, timeS: 0 },
  ],
};

function PublicSprintProfilerPage() {
  const [input, setInput] = useState<SprintTestInput>(EXAMPLE_SPRINT_INPUT);
  const [result, setResult] = useState<SprintProfileResult | null>(() => calculateSprintProfile(EXAMPLE_SPRINT_INPUT));
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<SavedAssessment[]>([]);

  // Sprint replay animation state
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<0.25 | 0.5 | 1>(0.5);
  const [replayTime, setReplayTime] = useState(0);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setHistory(JSON.parse(raw) as SavedAssessment[]);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (!playing || !result) return;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = ((now - last) / 1000) * speed;
      last = now;
      setReplayTime((prev) => {
        const next = prev + dt;
        if (next >= result.totalTimeS) {
          setPlaying(false);
          return result.totalTimeS;
        }
        return next;
      });
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [playing, speed, result]);

  const runCalculation = (targetInput: SprintTestInput = input, saveHistory = true) => {
    const res = calculateSprintProfile(targetInput);
    if (!res) {
      setError("Enter at least 4 strictly increasing split times (e.g. 5m: 1.04s, 10m: 1.76s, 15m: 2.41s, 20m: 3.03s).");
      setResult(null);
      return;
    }
    setError(null);
    setResult(res);
    setReplayTime(0);
    setPlaying(false);
    if (saveHistory) {
      const entry: SavedAssessment = {
        id: `${Date.now()}`,
        athlete: targetInput.athlete.trim() || "Athlete",
        date: targetInput.date,
        f0: res.f0,
        v0: res.v0,
        pmax: res.pmax,
        fvBalancePct: res.fvBalancePct,
        goalDistanceM: targetInput.goalDistanceM,
      };
      setHistory((prev) => {
        const next = [entry, ...prev].slice(0, 8);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    }
  };

  const maxDist = useMemo(() => Math.max(20, ...input.splits.map((s) => s.distanceM)), [input.splits]);
  const replayDist = result
    ? Math.min(maxDist, result.vmax * (replayTime + result.tau * Math.exp(-replayTime / result.tau) - result.tau))
    : 0;
  const replayVel = result ? result.vmax * (1 - Math.exp(-replayTime / result.tau)) : 0;

  return (
    <MarketingPage>
      <div className="mx-auto max-w-7xl px-5 py-10">
        <div className="mx-auto max-w-3xl text-center">
          <p className="eyebrow text-primary">Free Coach Tool · No Account Needed</p>
          <h1 className="mt-2 font-display text-3xl font-bold uppercase tracking-wide sm:text-5xl">
            Force–Velocity Sprint Profiler
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Enter 4–6 maximal sprint split times to build a Morin &amp; Samozino (2016) Force–Velocity–Power profile,
            inspect the modelled acceleration curve, and identify force vs velocity training priorities.
          </p>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          {/* Left: Inputs */}
          <section className="panel space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold uppercase tracking-wide">Sprint Test Input</h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setInput(EXAMPLE_SPRINT_INPUT);
                    runCalculation(EXAMPLE_SPRINT_INPUT, false);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground hover:border-primary hover:text-primary"
                >
                  <Sparkles className="size-3.5" /> Load example
                </button>
                <MethodologyButton topic="sprint-fv" label="Science" />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="eyebrow">Athlete</span>
                <input
                  className="control mt-1"
                  value={input.athlete}
                  onChange={(e) => setInput((p) => ({ ...p, athlete: e.target.value }))}
                />
              </label>
              <label className="block">
                <span className="eyebrow">Test date</span>
                <input
                  type="date"
                  className="control mt-1"
                  value={input.date}
                  onChange={(e) => setInput((p) => ({ ...p, date: e.target.value }))}
                />
              </label>
              <label className="block">
                <span className="eyebrow">Body mass (kg)</span>
                <input
                  type="number"
                  min={35}
                  max={130}
                  className="control mt-1"
                  value={input.massKg}
                  onChange={(e) => setInput((p) => ({ ...p, massKg: Number(e.target.value) || 70 }))}
                />
              </label>
              <label className="block">
                <span className="eyebrow">Height (cm)</span>
                <input
                  type="number"
                  min={140}
                  max={215}
                  className="control mt-1"
                  value={input.heightCm}
                  onChange={(e) => setInput((p) => ({ ...p, heightCm: Number(e.target.value) || 175 }))}
                />
              </label>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="eyebrow">Timing gates (cumulative seconds)</span>
                <div className="flex gap-1">
                  {(["20m", "30m", "40m"] as const).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setInput((p) => ({ ...p, splits: GATE_PRESETS[preset].map((s) => ({ ...s })) }))}
                      className="rounded border border-border px-2 py-0.5 text-[0.7rem] text-muted-foreground hover:border-primary hover:text-primary"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {input.splits.map((s, idx) => (
                  <label key={`${s.distanceM}-${idx}`} className="rounded-md border border-border bg-surface-2/50 p-2">
                    <span className="eyebrow block">{s.distanceM} m gate</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      className="control mt-1 text-center font-mono"
                      value={s.timeS || ""}
                      placeholder="0.00 s"
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setInput((p) => ({
                          ...p,
                          splits: p.splits.map((sp, i) => (i === idx ? { ...sp, timeS: Number.isFinite(val) ? val : 0 } : sp)),
                        }));
                      }}
                    />
                  </label>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block">
                <span className="eyebrow">Goal distance</span>
                <select
                  className="control mt-1"
                  value={input.goalDistanceM}
                  onChange={(e) => {
                    const g = Number(e.target.value) as 10 | 20 | 30;
                    const next = { ...input, goalDistanceM: g };
                    setInput(next);
                    if (result) runCalculation(next, false);
                  }}
                >
                  <option value={10}>10 m</option>
                  <option value={20}>20 m</option>
                  <option value={30}>30 m</option>
                </select>
              </label>
              <label className="block">
                <span className="eyebrow">Air temp (°C)</span>
                <input
                  type="number"
                  className="control mt-1"
                  value={input.tempC}
                  onChange={(e) => setInput((p) => ({ ...p, tempC: Number(e.target.value) || 20 }))}
                />
              </label>
              <label className="block">
                <span className="eyebrow">Pressure (hPa)</span>
                <input
                  type="number"
                  className="control mt-1"
                  value={input.pressureHpa}
                  onChange={(e) => setInput((p) => ({ ...p, pressureHpa: Number(e.target.value) || 1013 }))}
                />
              </label>
            </div>

            {error ? <p className="rounded-md bg-destructive/10 p-2.5 text-xs text-destructive">{error}</p> : null}

            <button
              type="button"
              onClick={() => runCalculation(input, true)}
              className="w-full rounded-md bg-primary py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              Calculate Force–Velocity Profile
            </button>
          </section>

          {/* Right: Results & Replay */}
          <section className="space-y-4">
            {result ? (
              <>
                {/* Animated Sprint Replay */}
                <div className="panel p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="eyebrow text-primary">Sprint Replay</p>
                      <p className="font-mono text-sm font-semibold">
                        {replayTime.toFixed(2)} s · {replayDist.toFixed(1)} / {maxDist} m · {replayVel.toFixed(1)} m/s
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (replayTime >= result.totalTimeS) setReplayTime(0);
                          setPlaying((p) => !p);
                        }}
                        className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
                      >
                        <Play className="size-3.5" /> {playing ? "Pause" : "Run sprint"}
                      </button>
                      <button
                        type="button"
                        aria-label="Reset replay"
                        onClick={() => {
                          setPlaying(false);
                          setReplayTime(0);
                        }}
                        className="rounded-md border border-border p-1.5 text-muted-foreground hover:text-foreground"
                      >
                        <RotateCcw className="size-3.5" />
                      </button>
                      {([0.25, 0.5, 1] as const).map((sp) => (
                        <button
                          key={sp}
                          type="button"
                          onClick={() => setSpeed(sp)}
                          className={cn(
                            "rounded border px-1.5 py-1 text-[0.7rem]",
                            speed === sp ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground",
                          )}
                        >
                          {sp}×
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="relative mt-4 h-12 rounded-lg border border-border bg-pitch/90 px-3">
                    {input.splits.map((s) => (
                      <div
                        key={s.distanceM}
                        style={{ left: `${(s.distanceM / maxDist) * 94 + 3}%` }}
                        className="absolute bottom-1 top-1 border-l border-dashed border-white/40"
                      >
                        <span className="absolute -bottom-0.5 -translate-x-1/2 text-[0.6rem] font-semibold text-white/80">
                          {s.distanceM}m
                        </span>
                      </div>
                    ))}
                    <div
                      style={{ left: `${(replayDist / maxDist) * 94 + 3}%` }}
                      className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-yellow-400 shadow"
                    />
                  </div>
                </div>

                {/* Mechanical Metrics */}
                <div className="panel p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="eyebrow text-primary">Profile Report · {input.athlete || "Athlete"}</p>
                      <h2 className="font-display text-lg font-semibold uppercase tracking-wide">
                        {result.fvBalancePct}% F–V Balance ({input.goalDistanceM} m goal)
                      </h2>
                    </div>
                    <span
                      className={cn(
                        "rounded-full px-3 py-1 text-xs font-semibold",
                        result.fitErrorM <= 0.3
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                          : "bg-amber-500/15 text-amber-700 dark:text-amber-400",
                      )}
                    >
                      Fit error: {result.fitErrorM} m {result.fitErrorM <= 0.3 ? "· Good fit" : "· Check gates"}
                    </span>
                  </div>

                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-border text-muted-foreground">
                          <th className="py-2 font-semibold">Measure</th>
                          <th className="py-2 font-semibold">Athlete Now</th>
                          <th className="py-2 font-semibold">Optimal Balance (same Pmax)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border font-mono">
                        <tr>
                          <td className="py-2 font-sans font-medium">F₀ · Early horizontal force</td>
                          <td className="py-2 font-semibold text-foreground">{result.f0} N/kg</td>
                          <td className="py-2 text-muted-foreground">{result.optF0} N/kg</td>
                        </tr>
                        <tr>
                          <td className="py-2 font-sans font-medium">V₀ · Theoretical velocity</td>
                          <td className="py-2 font-semibold text-foreground">{result.v0} m/s</td>
                          <td className="py-2 text-muted-foreground">{result.optV0} m/s</td>
                        </tr>
                        <tr>
                          <td className="py-2 font-sans font-medium">Pmax · Horizontal power</td>
                          <td className="py-2 font-semibold text-primary">{result.pmax} W/kg</td>
                          <td className="py-2 text-muted-foreground">{result.pmax} W/kg (fixed)</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* Force-Velocity SVG Chart */}
                  <div className="mt-4 rounded-lg border border-border bg-surface-2/40 p-3">
                    <p className="eyebrow mb-2">Force–Velocity Line (Athlete solid · Optimal dashed)</p>
                    <svg viewBox="0 0 360 150" className="w-full">
                      <line x1="36" y1="125" x2="345" y2="125" stroke="currentColor" strokeOpacity="0.25" />
                      <line x1="36" y1="15" x2="36" y2="125" stroke="currentColor" strokeOpacity="0.25" />
                      {/* Optimal dashed */}
                      <line
                        x1="36"
                        y1={125 - Math.min(105, (result.optF0 / 12) * 105)}
                        x2={36 + Math.min(300, (result.optV0 / 12) * 300)}
                        y2="125"
                        stroke="#94a3b8"
                        strokeWidth="2.5"
                        strokeDasharray="6 4"
                      />
                      {/* Athlete solid */}
                      <line
                        x1="36"
                        y1={125 - Math.min(105, (result.f0 / 12) * 105)}
                        x2={36 + Math.min(300, (result.v0 / 12) * 300)}
                        y2="125"
                        stroke="#0052B4"
                        strokeWidth="3.5"
                      />
                      <text x="190" y="144" textAnchor="middle" fontSize="10" fill="currentColor" opacity="0.7">
                        Velocity (m/s)
                      </text>
                      <text x="14" y="72" textAnchor="middle" fontSize="10" fill="currentColor" opacity="0.7" transform="rotate(-90 14 72)">
                        Force (N/kg)
                      </text>
                    </svg>
                  </div>

                  {/* Coaching Focus */}
                  <div className="mt-4 rounded-lg border border-primary/25 bg-primary/5 p-4">
                    <p className="eyebrow text-primary">Coaching Focus</p>
                    <h3 className="mt-0.5 text-sm font-bold text-foreground">{result.focusTitle}</h3>
                    <p className="mt-1 text-xs text-muted-foreground">{result.focusSummary}</p>
                    <ul className="mt-2.5 list-disc space-y-1 pl-4 text-xs text-foreground">
                      {result.coachingPoints.map((pt) => (
                        <li key={pt}>{pt}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </>
            ) : null}

            {/* Recent browser assessments */}
            {history.length > 0 ? (
              <div className="panel p-4">
                <div className="flex items-center justify-between">
                  <p className="eyebrow">Recent assessments (saved in this browser)</p>
                  <button
                    type="button"
                    onClick={() => {
                      setHistory([]);
                      localStorage.removeItem(STORAGE_KEY);
                    }}
                    className="inline-flex items-center gap-1 text-[0.7rem] text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="size-3" /> Clear
                  </button>
                </div>
                <div className="mt-2 divide-y divide-border text-xs">
                  {history.map((h) => (
                    <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span className="font-medium text-foreground">
                        {h.athlete} <span className="text-muted-foreground">({h.date})</span>
                      </span>
                      <span className="font-mono text-muted-foreground">
                        F₀ {h.f0} · V₀ {h.v0} · Pmax {h.pmax} · {h.fvBalancePct}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </section>
        </div>

        {/* Bottom CTA */}
        <section className="mt-8 rounded-xl border border-primary/30 bg-primary/5 p-6 text-center">
          <p className="eyebrow text-primary">Track longitudinal speed &amp; fitness testing</p>
          <h2 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide">
            Store Every Squad Test, GPS Session &amp; Wellness Check-in in T4P
          </h2>
          <div className="mt-4 flex flex-wrap justify-center gap-3">
            <Link
              to="/tools/pitch-calculator"
              className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-4 py-2 text-xs font-semibold text-foreground hover:border-primary"
            >
              Open Pitch Load Calculator
            </Link>
            <Link
              to="/auth"
              search={{ mode: "signup" }}
              className="inline-flex items-center gap-2 rounded-md bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground"
            >
              Create free account <ArrowRight className="size-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => {
                activateDemo(true);
                window.location.assign("/dashboard");
              }}
              className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-4 py-2 text-xs font-semibold text-foreground hover:border-primary"
            >
              Explore live demo
            </button>
          </div>
        </section>
      </div>
    </MarketingPage>
  );
}