import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { BookOpen, X } from "lucide-react";

export type MethodologyTopic = "pitch-load" | "sprint-fv" | "acwr" | "fitness-tests";

const CONTENT: Record<
  MethodologyTopic,
  {
    badge: string;
    title: string;
    citation: string;
    summary: string;
    sections: { heading: string; body: string; formula?: string }[];
    limitations: string;
  }
> = {
  "pitch-load": {
    badge: "SPORTS MEDICINE · 2023",
    title: "Pre-Session Pitch Load & HSR Estimation",
    citation: "Dello Iacono, A., McLaren, S. J., Macpherson, T. W., et al. (2023). Sports Medicine, Table 5. DOI: 10.1007/s40279-022-01773-1.",
    summary:
      "Estimates expected High-Speed Running (19.8–25.2 km/h) and Sprinting (>25.2 km/h) per outfield player from playing area, pitch ratio, game orientation, and active duration.",
    sections: [
      {
        heading: "1. Area per player & pitch ratio",
        body: "Playing area is divided by every player on the pitch (including goalkeepers). Length-to-width ratio captures whether the game is elongated or square.",
        formula: "Area/player = (Length × Width) ÷ Total Players  |  X = (Area/player − 100) ÷ 25  |  Y = (Length ÷ Width − 1) ÷ 0.2",
      },
      {
        heading: "2. Published inclusive HSR rate (>19.8 km/h, m/min)",
        body: "Model band depends on outfield players per team (G = 0 for possession, G = 1 for scoring with goals):",
        formula: "2v2–4v4: 2.2 + 0.6X + 0.2Y − 0.2G  |  5v5–7v7: 0.7 + 0.9X + 0.3Y + 1.0G  |  8v8–10v10: 1.3 + 0.8X − 0.2Y + 0.3G",
      },
      {
        heading: "3. Closed-loop with actual GPS",
        body: "These figures are pre-session planning targets. Once you import your GPS file in T4P, Planned vs Actual HSR and Total Distance are compared automatically.",
      },
    ],
    limitations:
      "Models are pooled from players aged 17+. Touch limits, coach encouragement, floaters, and work-to-rest ratios alter real running exposure. Unopposed passing patterns and imbalances >50% are excluded from HSR regression.",
  },
  "sprint-fv": {
    badge: "BIOMECHANICS · 2016",
    title: "Horizontal Force–Velocity–Power Sprint Profiling",
    citation: "Morin, J.-B., & Samozino, P. (2016). Interpreting Power-Force-Velocity Profiles for Individualized and Specific Training. IJSPP, 11(2), 267–272.",
    summary:
      "Fits a mono-exponential acceleration curve to 4–6 cumulative split times (5–40 m) and accounts for aerodynamic drag using body mass, height, temperature, and air pressure.",
    sections: [
      {
        heading: "1. Velocity–time & distance–time fit",
        body: "Splits are fitted to the mono-exponential model to derive theoretical maximal speed (Vmax) and acceleration time constant (τ).",
        formula: "v(t) = Vmax · (1 − e^(−t/τ))   |   x(t) = Vmax · (t + τ · e^(−t/τ) − τ)",
      },
      {
        heading: "2. Mechanical outputs (F0, V0, Pmax)",
        body: "Horizontal ground reaction force is computed from acceleration plus air drag, yielding relative max force (F0 in N/kg), theoretical max velocity (V0 in m/s), and peak power (Pmax = F0 · V0 / 4).",
      },
      {
        heading: "3. Optimal F–V balance (100%)",
        body: "Holding current Pmax constant, the model calculates the F0/V0 slope that minimizes 10 m, 20 m, or 30 m sprint time. >110% indicates a force-oriented profile (velocity deficit); <90% indicates a velocity-oriented profile (early-force deficit).",
      },
    ],
    limitations:
      "Assumes still air and accurate timing gates. Starting after first propulsive movement without a measured delay correction can distort F0 and Pmax. Confirm findings with repeat tests.",
  },
  acwr: {
    badge: "LOAD MONITORING · 2016",
    title: "Acute:Chronic Workload Ratio (ACWR)",
    citation: "Gabbett, T. J. (2016). The training—injury prevention paradox. British Journal of Sports Medicine, 50(5), 273–280; Impellizzeri et al. (2020).",
    summary:
      "Compares recent 7-day acute load against the rolling 28-day chronic baseline to flag sudden spikes or under-loading.",
    sections: [
      {
        heading: "Sweet spot & spike thresholds",
        body: "Values between 0.80 and 1.30 indicate controlled progression. Above 1.50 flags an acute load spike; below 0.80 indicates under-loading or taper.",
        formula: "ACWR = Acute Load (7-day) ÷ Chronic Load (28-day weekly average)",
      },
    ],
    limitations:
      "ACWR is a decision-support indicator, not a standalone injury predictor. Always interpret alongside player wellness, injury history, and match congestion.",
  },
  "fitness-tests": {
    badge: "PHYSIOLOGY · 2008–2013",
    title: "Intermittent Fitness & MAS Testing",
    citation: "Buchheit, M. (2008, 2010). The 30-15 Intermittent Fitness Test; Bangsbo et al. (2008) Yo-Yo IR1.",
    summary:
      "Standardised field batteries used to anchor Maximal Aerobic Speed (MAS), repeated-sprint ability, and neuromuscular jump readiness.",
    sections: [
      {
        heading: "Prescription from field benchmarks",
        body: "Individual MAS and VIFT benchmarks scale high-intensity interval distances so every player trains at the same relative physiological stimulus.",
      },
    ],
    limitations:
      "Surface, footwear, wind, and motivation influence field test scores. Standardise warm-up and conditions across test dates.",
  },
};

export function MethodologyButton({
  topic,
  label = "Methodology & Science",
  className = "",
}: {
  topic: MethodologyTopic;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const data = CONTENT[topic];

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-2 px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary hover:text-primary ${className}`}
      >
        <BookOpen className="size-3.5" />
        <span>{label}</span>
      </button>

      {open && mounted
        ? createPortal(
            <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
              <button
                type="button"
                aria-label="Close methodology dialog"
                onClick={() => setOpen(false)}
                className="absolute inset-0 bg-foreground/40 backdrop-blur-sm"
              />
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="t4p-methodology-title"
                className="relative z-10 max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-border bg-background p-6 shadow-panel"
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="eyebrow text-primary">{data.badge}</p>
                    <h2 id="t4p-methodology-title" className="mt-1 font-display text-xl font-semibold uppercase tracking-wide">
                      {data.title}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Close"
                    className="rounded-md p-1 text-muted-foreground hover:bg-surface-2 hover:text-foreground"
                  >
                    <X className="size-4" />
                  </button>
                </div>

                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{data.summary}</p>

                <div className="mt-5 space-y-4">
                  {data.sections.map((s) => (
                    <div key={s.heading} className="rounded-lg border border-border bg-surface-2/60 p-3.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-foreground">{s.heading}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{s.body}</p>
                      {s.formula ? (
                        <p className="mt-2 rounded bg-background px-2.5 py-1.5 font-mono text-[0.7rem] text-foreground">
                          {s.formula}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>

                <div className="mt-5 rounded-lg border border-border/80 bg-muted/40 p-3.5 text-xs text-muted-foreground">
                  <p className="font-semibold text-foreground">Practical limitations</p>
                  <p className="mt-1 leading-relaxed">{data.limitations}</p>
                  <p className="mt-2 text-[0.7rem] text-primary">Reference: {data.citation}</p>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}