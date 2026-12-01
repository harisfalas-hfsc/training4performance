/* ------------------------------------------------------------------ */
/* Force–Velocity Sprint Profiling — Morin & Samozino (2016)           */
/* ------------------------------------------------------------------ */

export interface SprintSplit {
  distanceM: number;
  timeS: number;
}

export interface SprintTestInput {
  athlete: string;
  date: string;
  massKg: number;
  heightCm: number;
  tempC: number;
  pressureHpa: number;
  startCorrectionS: number;
  goalDistanceM: 10 | 20 | 30;
  splits: SprintSplit[];
}

export interface SprintProfileResult {
  vmax: number;
  tau: number;
  /** Relative maximal horizontal force (N/kg) */
  f0: number;
  /** Theoretical maximal velocity (m/s) */
  v0: number;
  /** Relative maximal horizontal power (W/kg) */
  pmax: number;
  /** Optimal F0 for selected goal distance at current Pmax */
  optF0: number;
  /** Optimal V0 for selected goal distance at current Pmax */
  optV0: number;
  /** F-V balance (%) = (actual slope / optimal slope) * 100. 100% = balanced, >100% = force-oriented (velocity deficit), <100% = velocity-oriented (force deficit) */
  fvBalancePct: number;
  /** Distance RMSE fit error in meters */
  fitErrorM: number;
  /** Modelled split predictions */
  curvePoints: { timeS: number; distanceM: number; velocityMs: number }[];
  orientation: "force-oriented" | "balanced" | "velocity-oriented";
  focusTitle: string;
  focusSummary: string;
  coachingPoints: string[];
  totalTimeS: number;
}

function modelDistance(t: number, vmax: number, tau: number): number {
  return vmax * (t + tau * Math.exp(-t / tau) - tau);
}

function modelVelocity(t: number, vmax: number, tau: number): number {
  return vmax * (1 - Math.exp(-t / tau));
}

function computeAirDragFactor(massKg: number, heightCm: number, tempC: number, pressureHpa: number): number {
  // Samozino et al. (2016) aerodynamic drag k (N·s²/m²)
  const rho = 1.293 * (pressureHpa / 1013.25) * (273.15 / (273.15 + tempC));
  const heightM = heightCm / 100;
  const af = 0.2025 * Math.pow(heightM, 0.725) * Math.pow(massKg, 0.425) * 0.266;
  const cd = 0.9;
  return 0.5 * rho * af * cd;
}

function timeForDistance(distM: number, vmax: number, tau: number): number {
  let lo = 0.1;
  let hi = 12;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (modelDistance(mid, vmax, tau) < distM) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export function calculateSprintProfile(input: SprintTestInput): SprintProfileResult | null {
  const validSplits = input.splits
    .filter((s) => Number.isFinite(s.distanceM) && Number.isFinite(s.timeS) && s.distanceM > 0 && s.timeS > 0)
    .sort((a, b) => a.distanceM - b.distanceM);

  if (validSplits.length < 4) return null;
  for (let i = 1; i < validSplits.length; i++) {
    if (validSplits[i]!.timeS <= validSplits[i - 1]!.timeS || validSplits[i]!.distanceM <= validSplits[i - 1]!.distanceM) {
      return null;
    }
  }

  const adjSplits = validSplits.map((s) => ({
    distanceM: s.distanceM,
    timeS: s.timeS + Math.max(0, input.startCorrectionS),
  }));

  // Grid search + coordinate refinement for (vmax, tau) minimizing squared distance error
  let bestVmax = 9.0;
  let bestTau = 1.1;
  let bestErr = Number.POSITIVE_INFINITY;

  const evalErr = (vm: number, ta: number) => {
    let sum = 0;
    for (const s of adjSplits) {
      const d = modelDistance(s.timeS, vm, ta) - s.distanceM;
      sum += d * d;
    }
    return sum;
  };

  for (let vm = 5.5; vm <= 12.5; vm += 0.25) {
    for (let ta = 0.5; ta <= 2.4; ta += 0.08) {
      const err = evalErr(vm, ta);
      if (err < bestErr) {
        bestErr = err;
        bestVmax = vm;
        bestTau = ta;
      }
    }
  }

  // Coordinate refinement
  let stepV = 0.2;
  let stepT = 0.06;
  for (let iter = 0; iter < 30; iter++) {
    let improved = false;
    for (const dv of [-stepV, 0, stepV]) {
      for (const dt of [-stepT, 0, stepT]) {
        if (dv === 0 && dt === 0) continue;
        const vm = Math.max(4.5, Math.min(14, bestVmax + dv));
        const ta = Math.max(0.35, Math.min(3.0, bestTau + dt));
        const err = evalErr(vm, ta);
        if (err < bestErr) {
          bestErr = err;
          bestVmax = vm;
          bestTau = ta;
          improved = true;
        }
      }
    }
    if (!improved) {
      stepV *= 0.5;
      stepT *= 0.5;
    }
  }

  const fitErrorM = Math.sqrt(bestErr / adjSplits.length);
  const k = computeAirDragFactor(input.massKg, input.heightCm, input.tempC, input.pressureHpa);

  // Sample F(t) and v(t) across 0.1s..maxTime and run linear regression F = F0 - slope * v
  const maxT = adjSplits[adjSplits.length - 1]!.timeS;
  const samples = 40;
  let sumV = 0;
  let sumF = 0;
  let sumVV = 0;
  let sumVF = 0;
  for (let i = 1; i <= samples; i++) {
    const t = (i / samples) * maxT;
    const v = modelVelocity(t, bestVmax, bestTau);
    const a = (bestVmax / bestTau) * Math.exp(-t / bestTau);
    const fRel = a + (k * v * v) / Math.max(30, input.massKg);
    sumV += v;
    sumF += fRel;
    sumVV += v * v;
    sumVF += v * fRel;
  }
  const n = samples;
  const slope = (n * sumVF - sumV * sumF) / Math.max(1e-6, n * sumVV - sumV * sumV);
  const f0 = (sumF - slope * sumV) / n;
  const v0 = Math.max(4, -f0 / Math.min(-0.05, slope));
  const pmax = (f0 * v0) / 4;

  // Optimal F-V balance at same Pmax for target distance (10m, 20m, or 30m)
  let optF0 = f0;
  let optV0 = v0;
  let bestGoalTime = Number.POSITIVE_INFINITY;
  for (let candF0 = 3.5; candF0 <= 12.0; candF0 += 0.05) {
    const candV0 = (4 * pmax) / candF0;
    const candTau = candV0 / candF0;
    const tGoal = timeForDistance(input.goalDistanceM, candV0, candTau);
    if (tGoal < bestGoalTime) {
      bestGoalTime = tGoal;
      optF0 = candF0;
      optV0 = candV0;
    }
  }

  const actualSlope = f0 / v0;
  const optSlope = optF0 / optV0;
  const fvBalancePct = (actualSlope / optSlope) * 100;

  let orientation: SprintProfileResult["orientation"] = "balanced";
  let focusTitle = "Well-balanced force–velocity profile";
  let focusSummary = `At current horizontal power (${pmax.toFixed(1)} W/kg), this athlete sits close to the modelled optimum for ${input.goalDistanceM} m.`;
  let coachingPoints = [
    "Develop overall horizontal power (Pmax) while maintaining the current balance.",
    "Combine short maximal starts (5–15 m) with flying high-speed sprints (20–30 m).",
    "Retest with the same timing setup every 4–6 weeks to track progression.",
  ];

  if (fvBalancePct > 110) {
    orientation = "force-oriented";
    focusTitle = "Develop later acceleration & high-velocity force";
    focusSummary = `Profile is more force-oriented (${fvBalancePct.toFixed(0)}%) than optimal for ${input.goalDistanceM} m — relative velocity deficit in the later acceleration phase.`;
    coachingPoints = [
      `Use unresisted maximal sprints through ${input.goalDistanceM}–30 m with full recovery (3–4 min).`,
      "Include flying 10–20 m sprints and wicket runs to build force application at higher velocities.",
      "Maintain short 5–10 m starts to preserve early acceleration strength.",
    ];
  } else if (fvBalancePct < 90) {
    orientation = "velocity-oriented";
    focusTitle = "Develop early acceleration & horizontal force";
    focusSummary = `Profile is more velocity-oriented (${fvBalancePct.toFixed(0)}%) than optimal for ${input.goalDistanceM} m — relative force deficit in the opening steps.`;
    coachingPoints = [
      "Use heavy sled pushes/pulls (50–80% body mass) over 10–15 m with full recovery.",
      "Emphasise horizontal plyometrics (broad jumps, bounding) and explosive 5–10 m starts.",
      "Keep one weekly high-speed exposure to maintain top-end velocity.",
    ];
  }

  const curvePoints: SprintProfileResult["curvePoints"] = [];
  for (let i = 0; i <= 30; i++) {
    const t = (i / 30) * maxT;
    curvePoints.push({
      timeS: Number(t.toFixed(2)),
      distanceM: Number(modelDistance(t, bestVmax, bestTau).toFixed(2)),
      velocityMs: Number(modelVelocity(t, bestVmax, bestTau).toFixed(2)),
    });
  }

  return {
    vmax: Number(bestVmax.toFixed(2)),
    tau: Number(bestTau.toFixed(2)),
    f0: Number(f0.toFixed(2)),
    v0: Number(v0.toFixed(2)),
    pmax: Number(pmax.toFixed(2)),
    optF0: Number(optF0.toFixed(2)),
    optV0: Number(optV0.toFixed(2)),
    fvBalancePct: Number(fvBalancePct.toFixed(1)),
    fitErrorM: Number(fitErrorM.toFixed(2)),
    curvePoints,
    orientation,
    focusTitle,
    focusSummary,
    coachingPoints,
    totalTimeS: Number(maxT.toFixed(2)),
  };
}

export const EXAMPLE_SPRINT_INPUT: SprintTestInput = {
  athlete: "Sample Midfielder",
  date: new Date().toISOString().slice(0, 10),
  massKg: 74,
  heightCm: 179,
  tempC: 20,
  pressureHpa: 1013,
  startCorrectionS: 0,
  goalDistanceM: 20,
  splits: [
    { distanceM: 5, timeS: 1.38 },
    { distanceM: 10, timeS: 2.12 },
    { distanceM: 15, timeS: 2.79 },
    { distanceM: 20, timeS: 3.42 },
    { distanceM: 25, timeS: 4.04 },
    { distanceM: 30, timeS: 4.65 },
  ],
};