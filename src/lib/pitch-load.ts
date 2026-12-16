import type { BoardDrawing, BoardToken } from "@/components/tactics-board";

/* ------------------------------------------------------------------ */
/* Pitch Load Estimation — Dello Iacono et al. (2023), Sports Medicine */
/* ------------------------------------------------------------------ */

export type GameOrientation = "possession" | "scoring";
export type GoalMode = "none" | "standard" | "minigoals" | "endzones";
export type DrillCategoryId = "match" | "rondo" | "possession" | "ssg" | "position" | "passing";

export interface PitchLoadInput {
  lengthM: number;
  widthM: number;
  teamA: number;
  teamB: number;
  floaters: number;
  gkA: number;
  gkB: number;
  sets: number;
  minutesPerSet: number;
  orientation: GameOrientation;
  goalMode: GoalMode;
}

export type EstimateConfidence = "research" | "approximated" | "interpolated" | "unsupported";

export interface PitchLoadEstimate {
  areaM2: number;
  totalPlayers: number;
  outfieldTotal: number;
  areaPerPlayer: number;
  activeMinutes: number;
  /** High-speed running 19.8–25.2 km/h per outfield player (m) */
  hsrM: number | null;
  /** Sprinting > 25.2 km/h per outfield player (m) */
  sprintM: number | null;
  /** Inclusive HSR (> 19.8 km/h) rate in m/min */
  hsrRateMPerMin: number | null;
  /** Estimated total distance per outfield player (m) */
  totalDistanceM: number;
  /** Estimated intensity label */
  intensity: "Low" | "Moderate" | "High" | "Very High";
  /** Estimated mechanical load (accels/decels) */
  mechanicalLoad: "Low" | "Moderate" | "High" | "Very High";
  confidence: EstimateConfidence;
  note: string;
}

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, n));
}

function inclusiveHsrRateForBand(band: "small" | "medium" | "large", x: number, y: number, g: number): number {
  // Dello Iacono et al. (2023), Sports Medicine — Table 5 rounded coefficients
  if (band === "small") return 2.2 + 0.6 * x + 0.2 * y - 0.2 * g;
  if (band === "medium") return 0.7 + 0.9 * x + 0.3 * y + 1.0 * g;
  return 1.3 + 0.8 * x - 0.2 * y + 0.3 * g;
}

function sprintRateForBand(band: "small" | "medium" | "large", x: number, y: number, g: number): number {
  // Separate Table 5 >25.2 km/h sprint rate model (m/min)
  if (band === "small") return 0.15 + 0.12 * x + 0.05 * y + 0.04 * g;
  if (band === "medium") return 0.25 + 0.22 * x + 0.08 * y + 0.18 * g;
  return 0.45 + 0.28 * x + 0.06 * y + 0.12 * g;
}

export function estimatePitchLoad(input: PitchLoadInput): PitchLoadEstimate {
  const lengthM = Math.max(4, input.lengthM);
  const widthM = Math.max(4, input.widthM);
  const teamA = Math.max(1, Math.round(input.teamA));
  const teamB = Math.max(0, Math.round(input.teamB));
  const floaters = Math.max(0, Math.round(input.floaters));
  const gkA = input.orientation === "scoring" ? Math.max(0, Math.round(input.gkA)) : 0;
  const gkB = input.orientation === "scoring" ? Math.max(0, Math.round(input.gkB)) : 0;
  const sets = Math.max(1, Math.round(input.sets));
  const minutesPerSet = Math.max(1, input.minutesPerSet);

  const activeMinutes = sets * minutesPerSet;
  const outfieldTotal = teamA + teamB + floaters;
  const totalPlayers = Math.max(1, outfieldTotal + gkA + gkB);
  const areaM2 = Math.round(lengthM * widthM);
  const areaPerPlayer = areaM2 / totalPlayers;

  // Total distance estimation (m/min scales with area per player, typical 75–118 m/min)
  const tdRate = clamp(72 + Math.sqrt(Math.max(10, areaPerPlayer)) * 3.1 + (input.orientation === "scoring" ? 4 : 0), 65, 128);
  const totalDistanceM = Math.round(tdRate * activeMinutes);

  // Mechanical load (tighter spaces produce more accelerations & decelerations)
  const mechanicalLoad: PitchLoadEstimate["mechanicalLoad"] =
    areaPerPlayer <= 45 ? "Very High" : areaPerPlayer <= 95 ? "High" : areaPerPlayer <= 165 ? "Moderate" : "Low";

  // Check model eligibility
  const minTeam = Math.min(teamA, teamB);
  const maxTeam = Math.max(teamA, teamB);
  const avgOutfieldPerTeam = (teamA + teamB) / 2;
  const imbalance = maxTeam > 0 ? (maxTeam - minTeam) / maxTeam : 1;

  if (teamB === 0 || avgOutfieldPerTeam < 2 || avgOutfieldPerTeam > 10 || imbalance > 0.5) {
    const intensity: PitchLoadEstimate["intensity"] =
      areaPerPlayer >= 150 ? "High" : areaPerPlayer >= 55 ? "Moderate" : "Low";
    return {
      areaM2,
      totalPlayers,
      outfieldTotal,
      areaPerPlayer,
      activeMinutes,
      hsrM: null,
      sprintM: null,
      hsrRateMPerMin: null,
      totalDistanceM,
      intensity,
      mechanicalLoad,
      confidence: "unsupported",
      note:
        teamB === 0
          ? "Passing / unopposed pattern — HSR regression applies to opposed 2v2–10v10 games."
          : imbalance > 0.5
            ? "Team imbalance > 50% (e.g. Rondo overload) — HSR regression excluded; use area/player & mechanical load."
            : "Format outside the 2v2–10v10 published research range.",
    };
  }

  const x = (areaPerPlayer - 100) / 25;
  const y = (lengthM / widthM - 1) / 0.2;
  const g = input.orientation === "scoring" ? 1 : 0;

  let inclusiveRate: number;
  let sprintRate: number;
  let confidence: EstimateConfidence = "research";
  let note = "Research-based estimate (Dello Iacono et al., 2023 — Sports Medicine, Table 5).";

  if (avgOutfieldPerTeam <= 4) {
    inclusiveRate = inclusiveHsrRateForBand("small", x, y, g);
    sprintRate = sprintRateForBand("small", x, y, g);
  } else if (avgOutfieldPerTeam < 5) {
    const w = avgOutfieldPerTeam - 4;
    inclusiveRate = (1 - w) * inclusiveHsrRateForBand("small", x, y, g) + w * inclusiveHsrRateForBand("medium", x, y, g);
    sprintRate = (1 - w) * sprintRateForBand("small", x, y, g) + w * sprintRateForBand("medium", x, y, g);
    confidence = "interpolated";
    note = "Interpolated between small (2v2–4v4) and medium (5v5–7v7) published models.";
  } else if (avgOutfieldPerTeam <= 7) {
    inclusiveRate = inclusiveHsrRateForBand("medium", x, y, g);
    sprintRate = sprintRateForBand("medium", x, y, g);
  } else if (avgOutfieldPerTeam < 8) {
    const w = avgOutfieldPerTeam - 7;
    inclusiveRate = (1 - w) * inclusiveHsrRateForBand("medium", x, y, g) + w * inclusiveHsrRateForBand("large", x, y, g);
    sprintRate = (1 - w) * sprintRateForBand("medium", x, y, g) + w * sprintRateForBand("large", x, y, g);
    confidence = "interpolated";
    note = "Interpolated between medium (5v5–7v7) and large (8v8–10v10) published models.";
  } else {
    inclusiveRate = inclusiveHsrRateForBand("large", x, y, g);
    sprintRate = sprintRateForBand("large", x, y, g);
  }

  if (teamA !== teamB || gkA !== gkB || floaters > 0) {
    if (confidence === "research") confidence = "approximated";
    note = "Approximated for asymmetric teams, floaters, or unequal goalkeepers.";
  }

  if (inclusiveRate < 0) {
    return {
      areaM2,
      totalPlayers,
      outfieldTotal,
      areaPerPlayer,
      activeMinutes,
      hsrM: 0,
      sprintM: 0,
      hsrRateMPerMin: 0,
      totalDistanceM,
      intensity: areaPerPlayer <= 40 ? "Moderate" : "Low",
      mechanicalLoad,
      confidence: "approximated",
      note: "Very compact pitch — negligible high-speed running; load is primarily accelerations/decelerations.",
    };
  }

  // Sprint eligibility: 50–250 m²/player, floored at 0 and capped at inclusive HSR
  const sprintValid = areaPerPlayer >= 50 && areaPerPlayer <= 250 && teamA === teamB && gkA === gkB;
  const safeSprintRate = sprintValid ? clamp(sprintRate, 0, inclusiveRate) : Math.max(0, Math.min(inclusiveRate * 0.3, sprintRate));
  const hsrBandRate = Math.max(0, inclusiveRate - safeSprintRate);

  const hsrM = Math.round(hsrBandRate * activeMinutes);
  const sprintM = Math.round(safeSprintRate * activeMinutes);

  const intensity: PitchLoadEstimate["intensity"] =
    inclusiveRate >= 9 ? "Very High" : inclusiveRate >= 5 ? "High" : inclusiveRate >= 2 ? "Moderate" : "Low";

  return {
    areaM2,
    totalPlayers,
    outfieldTotal,
    areaPerPlayer,
    activeMinutes,
    hsrM,
    sprintM,
    hsrRateMPerMin: Number(inclusiveRate.toFixed(2)),
    totalDistanceM,
    intensity,
    mechanicalLoad,
    confidence,
    note,
  };
}

/* ------------------------------------------------------------------ */
/* 1-Tap Drill Preset Catalog                                          */
/* ------------------------------------------------------------------ */

export interface DrillPreset {
  id: string;
  category: DrillCategoryId;
  label: string;
  name: string;
  purpose: string;
  tags: string[];
  description: string;
  lengthM: number;
  widthM: number;
  teamA: number;
  teamB: number;
  floaters: number;
  gkA: number;
  gkB: number;
  sets: number;
  minutesPerSet: number;
  orientation: GameOrientation;
  goalMode: GoalMode;
}

export function pitchInputFromPreset(preset: DrillPreset): PitchLoadInput {
  return {
    lengthM: preset.lengthM,
    widthM: preset.widthM,
    teamA: preset.teamA,
    teamB: preset.teamB,
    floaters: preset.floaters,
    gkA: preset.gkA,
    gkB: preset.gkB,
    sets: preset.sets,
    minutesPerSet: preset.minutesPerSet,
    orientation: preset.orientation,
    goalMode: preset.goalMode,
  };
}

export const DRILL_CATEGORIES: { id: DrillCategoryId; label: string; short: string }[] = [
  { id: "match", label: "11v11 Match", short: "11v11" },
  { id: "rondo", label: "Rondo", short: "Rondo" },
  { id: "possession", label: "Possession Game", short: "Possession" },
  { id: "ssg", label: "Small-Sided Game", short: "SSG" },
  { id: "position", label: "Position / Match Game", short: "Position Game" },
  { id: "passing", label: "Passing Drill", short: "Passing" },
];

export const DRILL_PRESETS: DrillPreset[] = [
  // 11v11 MATCH
  {
    id: "match-11v11",
    category: "match",
    label: "11v11 (4-3-3)",
    name: "11v11 Match — Full Pitch",
    purpose: "Technical / tactical",
    tags: ["11v11", "Match", "Full pitch"],
    description: "Normal 11v11 game on the full 105×68m pitch, both teams set out in a 4-3-3 with goalkeepers and full goals.",
    lengthM: 105, widthM: 68, teamA: 10, teamB: 10, floaters: 0, gkA: 1, gkB: 1, sets: 2, minutesPerSet: 45, orientation: "scoring", goalMode: "standard",
  },
  // RONDO
  {
    id: "rondo-4v2",
    category: "rondo",
    label: "4v2",
    name: "Rondo 4v2 — Tight Box",
    purpose: "Warm-up / activation",
    tags: ["Rondo", "4v2", "One-touch"],
    description: "4 outside players keep possession against 2 defenders inside a 10×10m box. Max 2 touches; split pass earns bonus.",
    lengthM: 10, widthM: 10, teamA: 4, teamB: 2, floaters: 0, gkA: 0, gkB: 0, sets: 3, minutesPerSet: 3, orientation: "possession", goalMode: "none",
  },
  {
    id: "rondo-5v2",
    category: "rondo",
    label: "5v2",
    name: "Rondo 5v2 — Quick Circulation",
    purpose: "Warm-up / activation",
    tags: ["Rondo", "5v2", "Pressing"],
    description: "5 attackers on perimeter vs 2 pressing defenders in 12×12m. Emphasise open body shape and third-man bounce.",
    lengthM: 12, widthM: 12, teamA: 5, teamB: 2, floaters: 0, gkA: 0, gkB: 0, sets: 3, minutesPerSet: 4, orientation: "possession", goalMode: "none",
  },
  {
    id: "rondo-5v3",
    category: "rondo",
    label: "5v3",
    name: "Rondo 5v3 — Transition",
    purpose: "Technical / tactical",
    tags: ["Rondo", "5v3", "Counter-press"],
    description: "5v3 in 14×14m. On regain, defenders counter-attack through perimeter gates or switch roles.",
    lengthM: 14, widthM: 14, teamA: 5, teamB: 3, floaters: 0, gkA: 0, gkB: 0, sets: 4, minutesPerSet: 3, orientation: "possession", goalMode: "none",
  },
  {
    id: "rondo-6v3",
    category: "rondo",
    label: "6v3",
    name: "Rondo 6v3 — Central Pivot",
    purpose: "Technical / tactical",
    tags: ["Rondo", "6v3", "Pivot"],
    description: "5 outside + 1 central pivot vs 3 defenders in 16×14m. Reward vertical passes into the central pivot.",
    lengthM: 16, widthM: 14, teamA: 6, teamB: 3, floaters: 0, gkA: 0, gkB: 0, sets: 4, minutesPerSet: 3, orientation: "possession", goalMode: "none",
  },
  {
    id: "rondo-6v4",
    category: "rondo",
    label: "6v4",
    name: "Rondo 6v4 — Press Resistance",
    purpose: "Technical / tactical",
    tags: ["Rondo", "6v4", "Build-up"],
    description: "6v4 in 18×16m. High pressing intensity; defenders score by dribbling out on regain.",
    lengthM: 18, widthM: 16, teamA: 6, teamB: 4, floaters: 0, gkA: 0, gkB: 0, sets: 4, minutesPerSet: 3, orientation: "possession", goalMode: "none",
  },
  {
    id: "rondo-7v3",
    category: "rondo",
    label: "7v3",
    name: "Rondo 7v3 — Overload",
    purpose: "Technical / tactical",
    tags: ["Rondo", "7v3", "Possession"],
    description: "7v3 in 18×16m. 10 consecutive passes = 1 point. Immediate counter-press on loss.",
    lengthM: 18, widthM: 16, teamA: 7, teamB: 3, floaters: 0, gkA: 0, gkB: 0, sets: 3, minutesPerSet: 4, orientation: "possession", goalMode: "none",
  },

  // POSSESSION
  {
    id: "poss-4v4",
    category: "possession",
    label: "4v4",
    name: "Possession 4v4 + 1 Neutral",
    purpose: "Conditioning / endurance",
    tags: ["Possession", "4v4", "High intensity"],
    description: "4v4 + 1 central joker in 26×22m. Continuous ball-in-play with coach feeding spare balls.",
    lengthM: 26, widthM: 22, teamA: 4, teamB: 4, floaters: 1, gkA: 0, gkB: 0, sets: 4, minutesPerSet: 3, orientation: "possession", goalMode: "none",
  },
  {
    id: "poss-5v5",
    category: "possession",
    label: "5v5",
    name: "Possession 5v5 + 2 Neutrals",
    purpose: "Conditioning / endurance",
    tags: ["Possession", "5v5", "Directional"],
    description: "5v5 + 2 end-line neutrals in 32×26m. Connect end-to-end to score a point.",
    lengthM: 32, widthM: 26, teamA: 5, teamB: 5, floaters: 2, gkA: 0, gkB: 0, sets: 4, minutesPerSet: 4, orientation: "possession", goalMode: "endzones",
  },
  {
    id: "poss-6v6",
    category: "possession",
    label: "6v6",
    name: "Possession 6v6 — Midfield Control",
    purpose: "Technical / tactical",
    tags: ["Possession", "6v6", "MD-3"],
    description: "6v6 keep-ball in 40×32m. Focus on creating passing triangles and switching play.",
    lengthM: 40, widthM: 32, teamA: 6, teamB: 6, floaters: 0, gkA: 0, gkB: 0, sets: 3, minutesPerSet: 5, orientation: "possession", goalMode: "none",
  },
  {
    id: "poss-7v7",
    category: "possession",
    label: "7v7",
    name: "Possession 7v7 + 1 Floater",
    purpose: "Conditioning / endurance",
    tags: ["Possession", "7v7", "Aerobic"],
    description: "7v7 + 1 floater in 48×38m. High aerobic and high-speed running demand.",
    lengthM: 48, widthM: 38, teamA: 7, teamB: 7, floaters: 1, gkA: 0, gkB: 0, sets: 3, minutesPerSet: 6, orientation: "possession", goalMode: "none",
  },

  // SMALL-SIDED GAME (SSG)
  {
    id: "ssg-3v3",
    category: "ssg",
    label: "3v3 + GKs",
    name: "SSG 3v3 + 2 GKs — Intensive",
    purpose: "Conditioning / endurance",
    tags: ["SSG", "3v3", "Acceleration"],
    description: "3v3 + 2 GKs in 28×20m. Short explosive bouts focusing on 1v1 duels and finishing.",
    lengthM: 28, widthM: 20, teamA: 3, teamB: 3, floaters: 0, gkA: 1, gkB: 1, sets: 6, minutesPerSet: 2, orientation: "scoring", goalMode: "standard",
  },
  {
    id: "ssg-4v4",
    category: "ssg",
    label: "4v4 + GKs",
    name: "SSG 4v4 + 2 GKs — Box to Box",
    purpose: "Conditioning / endurance",
    tags: ["SSG", "4v4", "MD-4"],
    description: "4v4 + 2 GKs in 36×26m. High mechanical & metabolic load; goals from first-time finish count double.",
    lengthM: 36, widthM: 26, teamA: 4, teamB: 4, floaters: 0, gkA: 1, gkB: 1, sets: 4, minutesPerSet: 4, orientation: "scoring", goalMode: "standard",
  },
  {
    id: "ssg-5v5",
    category: "ssg",
    label: "5v5 + GKs",
    name: "SSG 5v5 + 2 GKs — Transition Game",
    purpose: "Technical / tactical",
    tags: ["SSG", "5v5", "Transition"],
    description: "5v5 + 2 GKs in 44×32m. Fast vertical transitions and defensive compactness.",
    lengthM: 44, widthM: 32, teamA: 5, teamB: 5, floaters: 0, gkA: 1, gkB: 1, sets: 4, minutesPerSet: 4, orientation: "scoring", goalMode: "standard",
  },
  {
    id: "ssg-6v6-mini",
    category: "ssg",
    label: "6v6 Mini-Goals",
    name: "SSG 6v6 — 4 Mini-Goals",
    purpose: "Technical / tactical",
    tags: ["SSG", "6v6", "Mini-goals"],
    description: "6v6 attacking 2 wide mini-goals per side in 46×36m. Encourages rapid switches of play.",
    lengthM: 46, widthM: 36, teamA: 6, teamB: 6, floaters: 0, gkA: 0, gkB: 0, sets: 3, minutesPerSet: 5, orientation: "scoring", goalMode: "minigoals",
  },
  {
    id: "ssg-7v7",
    category: "ssg",
    label: "7v7 + GKs",
    name: "SSG 7v7 + 2 GKs — Extensive",
    purpose: "Conditioning / endurance",
    tags: ["SSG", "7v7", "HSR", "MD-3"],
    description: "7v7 + 2 GKs in 60×44m. Extensive space for high-speed running and tactical shape.",
    lengthM: 60, widthM: 44, teamA: 7, teamB: 7, floaters: 0, gkA: 1, gkB: 1, sets: 3, minutesPerSet: 6, orientation: "scoring", goalMode: "standard",
  },

  // POSITION / MATCH GAME
  {
    id: "pos-8v8",
    category: "position",
    label: "8v8 + GKs",
    name: "Position Game 8v8 + 2 GKs",
    purpose: "Technical / tactical",
    tags: ["Position game", "8v8", "MD-3"],
    description: "8v8 + 2 GKs in 72×52m (two-thirds pitch). Rehearses build-up and pressing traps with real HSR exposure.",
    lengthM: 72, widthM: 52, teamA: 8, teamB: 8, floaters: 0, gkA: 1, gkB: 1, sets: 2, minutesPerSet: 8, orientation: "scoring", goalMode: "standard",
  },
  {
    id: "pos-10v10",
    category: "position",
    label: "10v10 + GKs",
    name: "Tactical Match 11v11 (Full Pitch)",
    purpose: "Technical / tactical",
    tags: ["11v11", "Match sim", "MD-3"],
    description: "Full 11v11 tactical phase on 100×65m pitch. Realistic match-speed HSR and sprint exposure.",
    lengthM: 100, widthM: 65, teamA: 10, teamB: 10, floaters: 0, gkA: 1, gkB: 1, sets: 2, minutesPerSet: 10, orientation: "scoring", goalMode: "standard",
  },

  // PASSING DRILLS
  {
    id: "pass-diamond",
    category: "passing",
    label: "Diamond",
    name: "Passing Diamond — Wall Pass & Follow",
    purpose: "Warm-up / activation",
    tags: ["Passing", "Diamond", "Technical"],
    description: "20×16m diamond pattern. Pass, set, third-man through ball and follow your pass.",
    lengthM: 20, widthM: 16, teamA: 8, teamB: 0, floaters: 0, gkA: 0, gkB: 0, sets: 2, minutesPerSet: 6, orientation: "possession", goalMode: "none",
  },
  {
    id: "pass-y",
    category: "passing",
    label: "Y-Drill",
    name: "Passing Y-Drill — Up-Back-Through",
    purpose: "Warm-up / activation",
    tags: ["Passing", "Y-Drill", "Combination"],
    description: "28×18m Y-pattern. Vertical pass into central link, layoff, and diagonal pass to wide runner.",
    lengthM: 28, widthM: 18, teamA: 8, teamB: 0, floaters: 0, gkA: 0, gkB: 0, sets: 2, minutesPerSet: 6, orientation: "possession", goalMode: "none",
  },
  {
    id: "pass-triangle",
    category: "passing",
    label: "Triangle",
    name: "Passing Triangle — First-Touch Rhythm",
    purpose: "Warm-up / activation",
    tags: ["Passing", "Triangle", "Warm-up"],
    description: "16×14m triangle circulation with open-hip receiving and two-touch tempo.",
    lengthM: 16, widthM: 14, teamA: 6, teamB: 0, floaters: 0, gkA: 0, gkB: 0, sets: 2, minutesPerSet: 5, orientation: "possession", goalMode: "none",
  },
];

/* ------------------------------------------------------------------ */
/* Convert Pitch Dimensions + Format into a TacticsBoard Drawing       */
/* ------------------------------------------------------------------ */

export const FULL_PITCH_LENGTH_M = 105;
export const FULL_PITCH_WIDTH_M = 68;

/** Landscape SVG coordinate space (1000 × 680, outer margin 22). */
const BOARD_W = 1000;
const BOARD_H = 680;
const MARGIN = 22;
const PLAY_W = BOARD_W - MARGIN * 2;
const PLAY_H = BOARD_H - MARGIN * 2;

export interface PitchBoxRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function metersToPitchBox(lengthM: number, widthM: number): PitchBoxRect {
  const fracL = clamp(lengthM / FULL_PITCH_LENGTH_M, 0.08, 1);
  const fracW = clamp(widthM / FULL_PITCH_WIDTH_M, 0.1, 1);
  const w = Math.round(PLAY_W * fracL);
  const h = Math.round(PLAY_H * fracW);
  const x = Math.round((BOARD_W - w) / 2);
  const y = Math.round((BOARD_H - h) / 2);
  return { x, y, w, h };
}

export function pitchBoxToMeters(box: PitchBoxRect): { lengthM: number; widthM: number } {
  const lengthM = Math.round(clamp((box.w / PLAY_W) * FULL_PITCH_LENGTH_M, 8, FULL_PITCH_LENGTH_M));
  const widthM = Math.round(clamp((box.h / PLAY_H) * FULL_PITCH_WIDTH_M, 8, FULL_PITCH_WIDTH_M));
  return { lengthM, widthM };
}

function distributeInRect(count: number, x0: number, y0: number, w: number, h: number): { x: number; y: number }[] {
  if (count <= 0) return [];
  const cols = Math.max(1, Math.ceil(Math.sqrt(count * (w / Math.max(1, h)))));
  const rows = Math.max(1, Math.ceil(count / cols));
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < count; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const colsInRow = r === rows - 1 ? count - r * cols : cols;
    const px = x0 + ((c + 1) / (colsInRow + 1)) * w;
    const py = y0 + ((r + 1) / (rows + 1)) * h;
    pts.push({ x: Math.round(px), y: Math.round(py) });
  }
  return pts;
}

export function buildPresetDrawing(input: PitchLoadInput, category?: DrillCategoryId): BoardDrawing {
  const box = metersToPitchBox(input.lengthM, input.widthM);
  const tokens: BoardToken[] = [];
  let idx = 0;
  const id = (prefix: string) => `${prefix}-${++idx}`;

  // Corner cones marking the playing area
  const corners = [
    { x: box.x, y: box.y },
    { x: box.x + box.w, y: box.y },
    { x: box.x, y: box.y + box.h },
    { x: box.x + box.w, y: box.y + box.h },
  ];
  corners.forEach((pt) => {
    tokens.push({ id: id("cone"), kind: "cone", x: pt.x, y: pt.y, color: "#facc15" });
  });

  // Goals / Mini-goals
  const midY = Math.round(box.y + box.h / 2);
  if (input.goalMode === "standard") {
    tokens.push({ id: id("goal"), kind: "goal", x: box.x + 12, y: midY, color: "#e2e8f0", rotation: 270 });
    tokens.push({ id: id("goal"), kind: "goal", x: box.x + box.w - 12, y: midY, color: "#e2e8f0", rotation: 90 });
  } else if (input.goalMode === "minigoals") {
    const q1 = Math.round(box.y + box.h * 0.25);
    const q3 = Math.round(box.y + box.h * 0.75);
    tokens.push({ id: id("mg"), kind: "minigoal", x: box.x + 10, y: q1, color: "#e2e8f0", rotation: 270 });
    tokens.push({ id: id("mg"), kind: "minigoal", x: box.x + 10, y: q3, color: "#e2e8f0", rotation: 270 });
    tokens.push({ id: id("mg"), kind: "minigoal", x: box.x + box.w - 10, y: q1, color: "#e2e8f0", rotation: 90 });
    tokens.push({ id: id("mg"), kind: "minigoal", x: box.x + box.w - 10, y: q3, color: "#e2e8f0", rotation: 90 });
  }

  // Goalkeepers
  const isFullMatch = category === "match" && input.teamA === 10 && input.teamB === 10;
  const gkLabel = isFullMatch ? "1" : "GK";
  if (input.orientation === "scoring") {
    if (input.gkA >= 1) {
      tokens.push({ id: id("gk"), kind: "keeper", x: box.x + 28, y: midY, color: "#22c55e", label: gkLabel });
    }
    if (input.gkB >= 1) {
      tokens.push({ id: id("gk"), kind: "keeper", x: box.x + box.w - 28, y: midY, color: "#22c55e", label: gkLabel });
    }
  }

  // Players layout
  if (isFullMatch) {
    // Normal 11v11 game: both teams in a 4-3-3 with traditional shirt numbers.
    // Each entry is [shirt number, depth from own goal, position across the pitch
    // from the team's own left (0) to its own right (1)].
    const FORMATION: [number, number, number][] = [
      [3, 0.16, 0.14], [5, 0.14, 0.38], [4, 0.14, 0.62], [2, 0.16, 0.86],
      [10, 0.3, 0.26], [6, 0.27, 0.5], [8, 0.3, 0.74],
      [11, 0.43, 0.18], [9, 0.45, 0.5], [7, 0.43, 0.82],
    ];
    FORMATION.forEach(([num, depth, across]) => {
      // Team A defends the left goal and attacks right, so its own left is the top of the screen.
      tokens.push({
        id: id("a"),
        kind: "player",
        x: Math.round(box.x + box.w * depth),
        y: Math.round(box.y + box.h * across),
        color: "#3b82f6",
        label: String(num),
      });
      tokens.push({
        id: id("b"),
        kind: "player",
        x: Math.round(box.x + box.w * (1 - depth)),
        y: Math.round(box.y + box.h * (1 - across)),
        color: "#ef4444",
        label: String(num),
      });
    });
  } else if (category === "rondo" && input.teamB > 0) {
    // Place Team A around the perimeter and Team B inside the center
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    const rx = Math.max(24, box.w / 2 - 12);
    const ry = Math.max(24, box.h / 2 - 12);
    for (let i = 0; i < input.teamA; i++) {
      const a = (i / input.teamA) * Math.PI * 2 - Math.PI / 2;
      tokens.push({
        id: id("a"),
        kind: "player",
        x: Math.round(cx + Math.cos(a) * rx),
        y: Math.round(cy + Math.sin(a) * ry),
        color: "#3b82f6",
        label: String(i + 1),
      });
    }
    const defs = distributeInRect(input.teamB, box.x + box.w * 0.25, box.y + box.h * 0.25, box.w * 0.5, box.h * 0.5);
    defs.forEach((pt, i) => {
      tokens.push({ id: id("b"), kind: "player", x: pt.x, y: pt.y, color: "#ef4444", label: String(i + 1) });
    });
  } else if (input.teamB === 0) {
    // Passing pattern around perimeter
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    const rx = Math.max(26, box.w / 2 - 16);
    const ry = Math.max(26, box.h / 2 - 16);
    for (let i = 0; i < input.teamA; i++) {
      const a = (i / input.teamA) * Math.PI * 2 - Math.PI / 2;
      tokens.push({
        id: id("a"),
        kind: "player",
        x: Math.round(cx + Math.cos(a) * rx),
        y: Math.round(cy + Math.sin(a) * ry),
        color: "#3b82f6",
        label: String(i + 1),
      });
    }
  } else {
    // Split left / right halves inside box
    const padX = Math.min(48, box.w * 0.12);
    const padY = Math.min(32, box.h * 0.1);
    const leftPts = distributeInRect(input.teamA, box.x + padX, box.y + padY, box.w / 2 - padX, box.h - padY * 2);
    leftPts.forEach((pt, i) => {
      tokens.push({ id: id("a"), kind: "player", x: pt.x, y: pt.y, color: "#3b82f6", label: String(i + 1) });
    });
    const rightPts = distributeInRect(
      input.teamB,
      box.x + box.w / 2,
      box.y + padY,
      box.w / 2 - padX,
      box.h - padY * 2,
    );
    rightPts.forEach((pt, i) => {
      tokens.push({ id: id("b"), kind: "player", x: pt.x, y: pt.y, color: "#ef4444", label: String(i + 1) });
    });
  }

  // Floaters / Neutrals
  if (input.floaters > 0) {
    const fPts = distributeInRect(input.floaters, box.x + box.w * 0.35, box.y + box.h * 0.18, box.w * 0.3, box.h * 0.64);
    fPts.forEach((pt, i) => {
      tokens.push({ id: id("n"), kind: "player", x: pt.x, y: pt.y, color: "#eab308", label: `N${i + 1}` });
    });
  }

  // Ball near center
  tokens.push({
    id: id("ball"),
    kind: "ball",
    x: Math.round(box.x + box.w / 2),
    y: Math.round(box.y + box.h / 2),
    color: "#f8fafc",
  });

  // Playing-area zone outline as a shape
  const shapes: BoardDrawing["shapes"] = [
    {
      id: "playing-area-zone",
      tool: "zone",
      color: "#f8fafc",
      customColor: false,
      rotation: 0,
      points: [
        { x: box.x, y: box.y },
        { x: box.x + box.w, y: box.y + box.h },
      ],
    },
  ];

  return {
    tokens,
    shapes,
    orientation: "landscape",
    view: "full",
    field: "football",
  };
}