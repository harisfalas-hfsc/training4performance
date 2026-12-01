import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowRight, Plus, Trash2 } from "lucide-react";
import { MarketingPage } from "@/components/marketing";
import { PitchPresetDesigner } from "@/components/pitch-preset-designer";
import { estimatePitchLoad, type PitchLoadEstimate, type PitchLoadInput } from "@/lib/pitch-load";
import { activateDemo } from "@/lib/demo";

export const Route = createFileRoute("/tools/pitch-calculator")({
  head: () => ({
    meta: [
      { title: "Free Football Pitch Load & HSR Calculator | T4P" },
      {
        name: "description",
        content:
          "Free football drill builder and High-Speed Running (HSR) & Sprint calculator. Choose 1-tap Rondo, Possession, or SSG presets, drag pitch dimensions, and export a WhatsApp drill card.",
      },
      { property: "og:title", content: "Free Football Pitch Load & HSR Calculator | T4P" },
      {
        property: "og:description",
        content:
          "Estimate High-Speed Running (19.8–25.2 km/h), Sprints (>25.2 km/h), and area per player live from pitch dimensions.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PublicPitchCalculatorPage,
});

interface SavedDrill {
  id: string;
  name: string;
  input: PitchLoadInput;
  estimate: PitchLoadEstimate;
}

const DEFAULT_INPUT: PitchLoadInput = {
  lengthM: 44,
  widthM: 32,
  teamA: 5,
  teamB: 5,
  floaters: 0,
  gkA: 1,
  gkB: 1,
  sets: 4,
  minutesPerSet: 4,
  orientation: "scoring",
  goalMode: "standard",
};

function PublicPitchCalculatorPage() {
  const [name, setName] = useState("SSG 5v5 + 2 GKs — Transition Game");
  const [description, setDescription] = useState(
    "5v5 + 2 GKs in 44×32m. Fast vertical transitions and defensive compactness.",
  );
  const [input, setInput] = useState<PitchLoadInput>(DEFAULT_INPUT);
  const [sessionDrills, setSessionDrills] = useState<SavedDrill[]>([]);

  const estimate = useMemo(() => estimatePitchLoad(input), [input]);

  const sessionTotals = useMemo(() => {
    const activeMin = sessionDrills.reduce((s, d) => s + d.estimate.activeMinutes, 0);
    const totalDist = sessionDrills.reduce((s, d) => s + d.estimate.totalDistanceM, 0);
    const hsrDrills = sessionDrills.filter((d) => d.estimate.hsrM !== null);
    const totalHsr = hsrDrills.reduce((s, d) => s + (d.estimate.hsrM ?? 0), 0);
    const totalSprint = hsrDrills.reduce((s, d) => s + (d.estimate.sprintM ?? 0), 0);
    return { activeMin, totalDist, totalHsr, totalSprint, hsrCount: hsrDrills.length };
  }, [sessionDrills]);

  const addToSession = () => {
    setSessionDrills((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${prev.length}`,
        name: name.trim() || `${input.teamA}v${input.teamB} Drill`,
        input: { ...input },
        estimate,
      },
    ]);
  };

  return (
    <MarketingPage>
      <div className="mx-auto max-w-7xl px-5 py-10">
        <div className="mx-auto max-w-3xl text-center">
          <p className="eyebrow text-primary">Free Coach Tool · No Account Needed</p>
          <h1 className="mt-2 font-display text-3xl font-bold uppercase tracking-wide sm:text-5xl">
            Football Pitch Load &amp; HSR Calculator
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Pick a 1-tap Rondo, Possession, or Small-Sided Game preset, drag the pitch corners to adjust length and width,
            and instantly estimate High-Speed Running (19.8–25.2 km/h), Sprinting (&gt;25.2 km/h), and area per player.
          </p>
        </div>

        <div className="mt-8 space-y-6">
          <div className="panel grid gap-3 p-4 sm:grid-cols-2">
            <label className="block">
              <span className="eyebrow">Drill title</span>
              <input
                className="control mt-1"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Rondo 5v2 or SSG 6v6"
              />
            </label>
            <label className="block">
              <span className="eyebrow">Coaching points / rules (printed on PNG card)</span>
              <input
                className="control mt-1"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Touch limits, scoring rules, pressing triggers..."
              />
            </label>
          </div>

          <PitchPresetDesigner
            value={input}
            title={name}
            description={description}
            showInteractivePitchPreview
            onChange={(next) => setInput(next)}
            onApplyPreset={({ preset }) => {
              if (!preset) return;
              setName(preset.name);
              setDescription(preset.description);
            }}
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={addToSession}
              className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              <Plus className="size-4" /> Add drill to session total
            </button>
            <Link
              to="/tools/sprint-profiler"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
            >
              Try Free Force–Velocity Sprint Profiler <ArrowRight className="size-3.5" />
            </Link>
          </div>

          {/* Session Accumulator */}
          <section className="panel p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="eyebrow text-primary">Session Planner</p>
                <h2 className="font-display text-lg font-semibold uppercase tracking-wide">
                  Your Session ({sessionDrills.length} {sessionDrills.length === 1 ? "drill" : "drills"})
                </h2>
              </div>
              {sessionDrills.length > 0 ? (
                <div className="flex flex-wrap gap-3 text-xs">
                  <span className="rounded-md border border-border bg-surface-2 px-3 py-1.5 font-semibold">
                    Active: {sessionTotals.activeMin} min
                  </span>
                  <span className="rounded-md border border-border bg-primary/10 px-3 py-1.5 font-semibold text-primary">
                    Total HSR: {sessionTotals.totalHsr} m
                  </span>
                  <span className="rounded-md border border-border bg-surface-2 px-3 py-1.5 font-semibold">
                    Total Sprint: {sessionTotals.totalSprint} m
                  </span>
                  <span className="rounded-md border border-border bg-surface-2 px-3 py-1.5 font-semibold">
                    Total Dist: {sessionTotals.totalDist.toLocaleString()} m
                  </span>
                </div>
              ) : null}
            </div>

            {sessionDrills.length === 0 ? (
              <p className="mt-3 text-xs text-muted-foreground">
                Configure a drill above and click “Add drill to session total” to build a full training session estimate.
              </p>
            ) : (
              <div className="mt-4 divide-y divide-border rounded-lg border border-border">
                {sessionDrills.map((d, idx) => (
                  <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-xs">
                    <div>
                      <p className="font-semibold text-foreground">
                        {idx + 1}. {d.name}
                      </p>
                      <p className="text-muted-foreground">
                        {d.input.teamA}v{d.input.teamB} · {d.input.lengthM}×{d.input.widthM}m (
                        {Math.round(d.estimate.areaPerPlayer)} m²/pl) · {d.input.sets}×{d.input.minutesPerSet} min
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-primary">
                        HSR: {d.estimate.hsrM !== null ? `${d.estimate.hsrM}m` : "—"}
                      </span>
                      <span className="font-mono text-muted-foreground">
                        Sprint: {d.estimate.sprintM !== null ? `${d.estimate.sprintM}m` : "—"}
                      </span>
                      <span className="font-mono text-foreground">{d.estimate.totalDistanceM}m</span>
                      <button
                        type="button"
                        aria-label={`Remove ${d.name}`}
                        onClick={() => setSessionDrills((prev) => prev.filter((item) => item.id !== d.id))}
                        className="rounded p-1 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Platform Conversion Banner */}
          <section className="rounded-xl border border-primary/30 bg-primary/5 p-6 text-center">
            <p className="eyebrow text-primary">Close the loop with real GPS</p>
            <h2 className="mt-1 font-display text-2xl font-bold uppercase tracking-wide">
              Compare Planned Loads Against Real GPS Data in T4P
            </h2>
            <p className="mx-auto mt-2 max-w-2xl text-sm text-muted-foreground">
              Inside Training 4 Performance, these drill targets connect directly to raw STATSports, Catapult, and CSV GPS
              imports, automated ACWR overload alerts, player wellness check-ins, and full match reports.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <Link
                to="/auth"
                search={{ mode: "signup" }}
                className="inline-flex items-center gap-2 rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"
              >
                Create free account <ArrowRight className="size-4" />
              </Link>
              <button
                type="button"
                onClick={() => {
                  activateDemo(true);
                  window.location.assign("/dashboard");
                }}
                className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-5 py-2.5 text-sm font-semibold text-foreground hover:border-primary"
              >
                Explore live demo
              </button>
            </div>
          </section>
        </div>
      </div>
    </MarketingPage>
  );
}