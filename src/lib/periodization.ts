/**
 * T4P season planning, match-day targets, readiness and return-to-play rules.
 *
 * Pure functions only — no stores and no browser APIs — so the same rules drive
 * the Season plan, the Daily briefing, the calendar and the tests.
 *
 * Nothing here calculates training load: load, ACWR, monotony and strain stay in
 * the load model (`gpsRowLoad`). This module only compares raw GPS volumes
 * (metres) against each player's 90-minute match numbers.
 */
import type { Availability, GpsDay, Position } from "@/data/performance";

/* ------------------------------------------------------------------ */
/* Dates                                                               */
/* ------------------------------------------------------------------ */

const DAY_MS = 86_400_000;
const utc = (iso: string) => new Date(`${iso}T00:00:00Z`).getTime();

export function addDays(iso: string, days: number): string {
  return new Date(utc(iso) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from `a` to `b` (positive when b is later). */
export function diffDays(a: string, b: string): number {
  return Math.round((utc(b) - utc(a)) / DAY_MS);
}

/** Monday of the week that contains `iso`. */
export function weekStart(iso: string): string {
  const dow = new Date(utc(iso)).getUTCDay(); // 0 = Sunday
  return addDays(iso, dow === 0 ? -6 : 1 - dow);
}

export function weekDates(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

/* ------------------------------------------------------------------ */
/* Match-day tags                                                      */
/* ------------------------------------------------------------------ */

export const MD_TAGS = ["MD", "MD+1", "MD+2", "MD+3", "MD-1", "MD-2", "MD-3", "MD-4", "MD-5"] as const;
export type MdTag = (typeof MD_TAGS)[number];
export type DayTag = MdTag | "TRAINING" | "OFF";

/** Reads a session's "Match-day cycle" label ("MD -3", "md+1", "MD") as a tag. */
export function parseMdTag(label: string | undefined | null): MdTag | null {
  const m = /^\s*MD\s*(?:([+-])\s*(\d))?\s*$/i.exec(label ?? "");
  if (!m) return null;
  if (!m[1]) return "MD";
  const tag = `MD${m[1]}${m[2]}`;
  return (MD_TAGS as readonly string[]).includes(tag) ? (tag as MdTag) : null;
}

/** The label format the Training Designer already uses: "MD", "MD -3", "MD +1". */
export function tagLabel(tag: DayTag): string {
  if (tag === "MD" || tag === "TRAINING" || tag === "OFF") return tag === "OFF" ? "DAY OFF" : tag;
  return `MD ${tag.slice(2)}`;
}

/**
 * Where a day sits in the match cycle.
 * The day before a match is always MD-1, the day after always MD+1; otherwise the
 * countdown to the next match (up to 5 days) wins over the count from the last.
 */
export function mdTagFor(date: string, matchDates: readonly string[]): MdTag | null {
  if (matchDates.includes(date)) return "MD";
  let toNext = Infinity;
  let sincePrev = Infinity;
  for (const m of matchDates) {
    const d = diffDays(date, m);
    if (d > 0 && d < toNext) toNext = d;
    if (d < 0 && -d < sincePrev) sincePrev = -d;
  }
  if (toNext === 1) return "MD-1";
  if (sincePrev === 1) return "MD+1";
  if (toNext <= 5) return `MD-${toNext}` as MdTag;
  if (sincePrev === 2) return "MD+2";
  if (sincePrev === 3) return "MD+3";
  return null;
}

/* ------------------------------------------------------------------ */
/* Day targets (share of a 90-minute match)                            */
/* ------------------------------------------------------------------ */

export interface DayPct {
  distancePct: number;
  hsrPct: number;
  sprintPct: number;
}

export interface DayTarget extends DayPct {
  tag: DayTag;
  focus: string;
  maxMinutes: number;
  /** Pitch size in plain words for the head coach. */
  area: string;
  /** Length of games / repetitions in plain words. */
  bouts: string;
  /** Football-language rules for the day — no sports-science jargon. */
  rules: string[];
  sessionType: string;
  plannedRpe: number;
}

export const DEFAULT_DAY_TARGETS: Record<DayTag, DayTarget> = {
  MD: {
    tag: "MD", focus: "Match", distancePct: 100, hsrPct: 100, sprintPct: 100, maxMinutes: 95,
    area: "Full pitch", bouts: "2 × 45 min",
    rules: ["Match day."],
    sessionType: "GAME", plannedRpe: 9,
  },
  "MD+1": {
    tag: "MD+1", focus: "Recovery for starters · top-up for the rest", distancePct: 25, hsrPct: 10, sprintPct: 5, maxMinutes: 45,
    area: "Small, low intensity", bouts: "Easy and short",
    rules: [
      "Players who started: recovery only — bike, mobility, pool. No football load.",
      "Players with under 45 match minutes: top up with small-sided games and a few sprints.",
      "Keep everyone under 45 minutes.",
    ],
    sessionType: "RECOVERY", plannedRpe: 3,
  },
  "MD+2": {
    tag: "MD+2", focus: "Day off or light recovery", distancePct: 30, hsrPct: 15, sprintPct: 5, maxMinutes: 45,
    area: "Small, low intensity", bouts: "Easy and short",
    rules: ["Legs are at their heaviest two days after a match.", "Day off, or light technical work only."],
    sessionType: "RECOVERY", plannedRpe: 3,
  },
  "MD+3": {
    tag: "MD+3", focus: "Back to normal training", distancePct: 50, hsrPct: 35, sprintPct: 25, maxMinutes: 70,
    area: "Medium: 100–150 m² per player", bouts: "3–5 min games",
    rules: ["Normal training can start again.", "Build the tempo up through the session."],
    sessionType: "FULL TRAINING", plannedRpe: 5,
  },
  "MD-5": {
    tag: "MD-5", focus: "Day off or individual work", distancePct: 40, hsrPct: 25, sprintPct: 15, maxMinutes: 60,
    area: "Medium: 100–150 m² per player", bouts: "3–5 min games",
    rules: ["Usually the day off in a one-match week.", "If you train: technical work and gym, nothing heavy."],
    sessionType: "FULL TRAINING", plannedRpe: 4,
  },
  "MD-4": {
    tag: "MD-4", focus: "Strength day — small spaces", distancePct: 60, hsrPct: 35, sprintPct: 25, maxMinutes: 75,
    area: "Small: 50–100 m² per player", bouts: "1–3 min games, many repetitions",
    rules: [
      "Small pitches and few players (3v3 to 5v5): lots of duels, stops and starts.",
      "Short games of 1–3 minutes with clear rest between them.",
      "No long runs — today is about braking, turning and accelerating.",
    ],
    sessionType: "FULL TRAINING", plannedRpe: 7,
  },
  "MD-3": {
    tag: "MD-3", focus: "Endurance day — big spaces", distancePct: 75, hsrPct: 75, sprintPct: 60, maxMinutes: 90,
    area: "Large: 200 m² per player or more", bouts: "4–8 min games",
    rules: [
      "Big pitches and big numbers (8v8 to 11v11).",
      "Longer games of 4–8 minutes so players cover real match distances.",
      "This is the main high-speed running day of the week.",
    ],
    sessionType: "FULL TRAINING", plannedRpe: 8,
  },
  "MD-2": {
    tag: "MD-2", focus: "Speed day — short and sharp", distancePct: 45, hsrPct: 35, sprintPct: 40, maxMinutes: 70,
    area: "Medium: 100–150 m² per player", bouts: "Actions under 10 s, full rest",
    rules: [
      "A few flat-out sprints with full rest (finishing, counter-attacks).",
      "Tactical work at walking or jogging pace is fine.",
      "Keep the total volume low — no long games.",
    ],
    sessionType: "FULL TRAINING", plannedRpe: 5,
  },
  "MD-1": {
    tag: "MD-1", focus: "Activation — set pieces", distancePct: 30, hsrPct: 15, sprintPct: 15, maxMinutes: 55,
    area: "Small: reaction games", bouts: "Very short, lots of rest",
    rules: [
      "Short and fresh: under an hour on the pitch.",
      "Reaction games, set pieces and team shape.",
      "No hard small-sided games and no long shooting sessions.",
    ],
    sessionType: "FULL TRAINING", plannedRpe: 3,
  },
  TRAINING: {
    tag: "TRAINING", focus: "General training", distancePct: 65, hsrPct: 50, sprintPct: 40, maxMinutes: 85,
    area: "Mixed pitch sizes", bouts: "3–6 min games",
    rules: ["No match within five days: a normal, complete training day.", "Mix small and big games."],
    sessionType: "FULL TRAINING", plannedRpe: 6,
  },
  OFF: {
    tag: "OFF", focus: "Day off", distancePct: 0, hsrPct: 0, sprintPct: 0, maxMinutes: 0,
    area: "—", bouts: "—", rules: ["Rest day."], sessionType: "RECOVERY", plannedRpe: 0,
  },
};

export const DAY_TAG_ORDER: DayTag[] = ["MD+1", "MD+2", "MD+3", "MD-5", "MD-4", "MD-3", "MD-2", "MD-1", "MD", "TRAINING"];

export function dayTargetFor(tag: DayTag, overrides?: Partial<Record<DayTag, DayPct>>): DayTarget {
  const base = DEFAULT_DAY_TARGETS[tag];
  const o = overrides?.[tag];
  return o ? { ...base, ...o } : base;
}

/* ------------------------------------------------------------------ */
/* 90-minute match benchmarks                                          */
/* ------------------------------------------------------------------ */

export interface MatchBenchmark {
  distance: number;
  hsr: number;
  sprint: number;
  accel: number;
  decel: number;
  maxSpeed: number;
}

export type BenchmarkSource = "manual" | "matches" | "position" | "reference";

export interface ResolvedBenchmark extends MatchBenchmark {
  source: BenchmarkSource;
  /** Matches used when the source is "matches". */
  matches: number;
}

/** Typical senior 90-minute values, used only until real match data exists. */
export const POSITION_REFERENCE: Record<Position, MatchBenchmark> = {
  GK: { distance: 5500, hsr: 60, sprint: 10, accel: 25, decel: 25, maxSpeed: 28 },
  CB: { distance: 9800, hsr: 550, sprint: 140, accel: 55, decel: 60, maxSpeed: 31 },
  FB: { distance: 10600, hsr: 850, sprint: 260, accel: 65, decel: 70, maxSpeed: 32.5 },
  CM: { distance: 11200, hsr: 750, sprint: 160, accel: 65, decel: 70, maxSpeed: 31 },
  AM: { distance: 10900, hsr: 850, sprint: 200, accel: 65, decel: 70, maxSpeed: 31.5 },
  W: { distance: 10700, hsr: 1000, sprint: 300, accel: 70, decel: 72, maxSpeed: 33 },
  ST: { distance: 10100, hsr: 800, sprint: 240, accel: 60, decel: 62, maxSpeed: 32.5 },
};

/** A match counts towards the benchmark only with at least this many minutes. */
export const MIN_MATCH_MINUTES = 45;
const BENCHMARK_MATCHES = 5;

/**
 * A player's own 90-minute numbers from his last matches: every match of 45+
 * minutes is scaled to 90 and the most recent five are averaged.
 */
export function autoBenchmark(
  rows: readonly GpsDay[],
  matchDates: readonly string[],
): (Omit<MatchBenchmark, "maxSpeed"> & { matches: number }) | null {
  const games = rows
    .filter((r) => matchDates.includes(r.date) && r.minutes >= MIN_MATCH_MINUTES)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, BENCHMARK_MATCHES);
  if (!games.length) return null;
  const per90 = (pick: (r: GpsDay) => number) =>
    Math.round(games.reduce((a, r) => a + (pick(r) / r.minutes) * 90, 0) / games.length);
  return {
    distance: per90((r) => r.distance),
    hsr: per90((r) => r.hsr),
    sprint: per90((r) => r.sprint),
    accel: per90((r) => r.accel),
    decel: per90((r) => r.decel),
    matches: games.length,
  };
}

export interface BenchmarkPlayer {
  id: string;
  position: Position;
}

/**
 * Manual numbers win; then the player's own matches; then the average of
 * team-mates in the same position; then the reference table.
 */
export function resolveBenchmark(
  player: BenchmarkPlayer,
  squad: readonly BenchmarkPlayer[],
  gps: readonly GpsDay[],
  matchDates: readonly string[],
  manual?: Partial<MatchBenchmark>,
): ResolvedBenchmark {
  const ref = POSITION_REFERENCE[player.position];
  const own = gps.filter((g) => g.playerId === player.id);
  const topSpeed = own.reduce((a, r) => Math.max(a, r.maxSpeed || 0), 0);
  const auto = autoBenchmark(own, matchDates);

  let base: Omit<MatchBenchmark, "maxSpeed">;
  let source: BenchmarkSource;
  let matches = 0;
  if (auto) {
    base = auto;
    source = "matches";
    matches = auto.matches;
  } else {
    const mates = squad
      .filter((p) => p.id !== player.id && p.position === player.position)
      .map((p) => autoBenchmark(gps.filter((g) => g.playerId === p.id), matchDates))
      .filter((b): b is NonNullable<typeof b> => b !== null);
    if (mates.length) {
      const mean = (pick: (b: (typeof mates)[number]) => number) =>
        Math.round(mates.reduce((a, b) => a + pick(b), 0) / mates.length);
      base = {
        distance: mean((b) => b.distance),
        hsr: mean((b) => b.hsr),
        sprint: mean((b) => b.sprint),
        accel: mean((b) => b.accel),
        decel: mean((b) => b.decel),
      };
      source = "position";
    } else {
      base = ref;
      source = "reference";
    }
  }

  const resolved: ResolvedBenchmark = {
    distance: base.distance,
    hsr: base.hsr,
    sprint: base.sprint,
    accel: base.accel,
    decel: base.decel,
    maxSpeed: topSpeed > 0 ? +topSpeed.toFixed(1) : ref.maxSpeed,
    source,
    matches,
  };
  if (manual) {
    let touched = false;
    for (const key of ["distance", "hsr", "sprint", "accel", "decel", "maxSpeed"] as const) {
      const v = manual[key];
      if (typeof v === "number" && v > 0) {
        resolved[key] = v;
        touched = true;
      }
    }
    if (touched) {
      resolved.source = "manual";
      resolved.matches = 0;
    }
  }
  return resolved;
}

/** Share of the 90-minute match number, in whole percent (0 when unknown). */
export function pctOfMatch(value: number, benchmark: number): number {
  return benchmark > 0 ? Math.round((value / benchmark) * 100) : 0;
}

export interface LoadTriple {
  distance: number;
  hsr: number;
  sprint: number;
}

export const ZERO_TRIPLE: LoadTriple = { distance: 0, hsr: 0, sprint: 0 };

/** The day's target in metres for one benchmark. */
export function targetMetres(target: DayPct, bench: LoadTriple, multiplier = 1): LoadTriple {
  return {
    distance: Math.round((bench.distance * target.distancePct * multiplier) / 100),
    hsr: Math.round((bench.hsr * target.hsrPct * multiplier) / 100),
    sprint: Math.round((bench.sprint * target.sprintPct * multiplier) / 100),
  };
}

/* ------------------------------------------------------------------ */
/* Weekly blueprints                                                   */
/* ------------------------------------------------------------------ */

export type BlueprintId = "one-game" | "two-game" | "pre-season" | "taper";

export interface Blueprint {
  id: BlueprintId;
  name: string;
  description: string;
  /** Scales every day target (1 = normal in-season week). */
  multiplier: number;
}

export const BLUEPRINTS: Blueprint[] = [
  { id: "one-game", name: "1-match week", description: "Recovery, day off, strength, endurance, speed, activation, match.", multiplier: 1 },
  { id: "two-game", name: "2-match week", description: "Recover and activate between the two matches — no heavy days.", multiplier: 1 },
  { id: "pre-season", name: "Pre-season build-up", description: "Two heavy blocks in the week, 15% above normal targets.", multiplier: 1.15 },
  { id: "taper", name: "Lighter week / break", description: "Three training days at about 70% of normal targets.", multiplier: 0.7 },
];

export const blueprintOf = (id: BlueprintId | undefined) =>
  BLUEPRINTS.find((b) => b.id === id) ?? BLUEPRINTS[0]!;

const PRE_SEASON_PATTERN: DayTag[] = ["MD-4", "MD-3", "MD-2", "OFF", "MD-4", "MD-3", "OFF"];
const TAPER_PATTERN: DayTag[] = ["OFF", "TRAINING", "MD-4", "OFF", "MD-2", "MD-1", "OFF"];

export interface WeekDay {
  date: string;
  tag: DayTag;
}

/**
 * Lays a blueprint over one Monday-to-Sunday week.
 * `matchDates` holds every known match (other weeks included) so the Monday
 * after a Sunday match is still a recovery day.
 */
export function buildWeek(start: string, blueprint: BlueprintId, matchDates: readonly string[]): WeekDay[] {
  const dates = weekDates(start);
  if (blueprint === "pre-season" || blueprint === "taper") {
    const pattern = blueprint === "pre-season" ? PRE_SEASON_PATTERN : TAPER_PATTERN;
    return dates.map((date, i) => {
      if (matchDates.includes(date)) return { date, tag: "MD" as DayTag };
      if (matchDates.includes(addDays(date, 1))) return { date, tag: "MD-1" as DayTag };
      return { date, tag: pattern[i] ?? "TRAINING" };
    });
  }
  const days: WeekDay[] = dates.map((date) => ({ date, tag: mdTagFor(date, matchDates) ?? "TRAINING" }));
  if (blueprint === "one-game") {
    // One day off per week, on the lightest day of the cycle.
    for (const pick of ["MD-5", "MD+2", "MD+3"] as const) {
      const hit = days.find((d) => d.tag === pick);
      if (hit) {
        hit.tag = "OFF";
        break;
      }
    }
  }
  return days;
}

/* ------------------------------------------------------------------ */
/* Planned vs actual                                                   */
/* ------------------------------------------------------------------ */

/** A session is flagged once it lands more than this far from the plan. */
export const PLAN_TOLERANCE_PCT = 20;

/** Signed difference of actual against target, in whole percent. */
export function deviationPct(actual: number, target: number): number {
  return target > 0 ? Math.round(((actual - target) / target) * 100) : 0;
}

export interface Compensation {
  level: "ok" | "over" | "under";
  distancePct: number;
  hsrPct: number;
  text: string;
}

/** Compares what the squad did with the plan and says what to change next. */
export function compensation(
  tag: DayTag,
  target: LoadTriple,
  actual: LoadTriple,
  nextTag: DayTag | null,
  tolerance = PLAN_TOLERANCE_PCT,
): Compensation {
  const distancePct = deviationPct(actual.distance, target.distance);
  const hsrPct = deviationPct(actual.hsr, target.hsr);
  const day = tagLabel(tag);
  const next = nextTag ? ` (${tagLabel(nextTag)})` : "";
  const fmt = (n: number) => `${n > 0 ? "+" : ""}${n}%`;
  const over = [
    distancePct > tolerance ? `total distance ${fmt(distancePct)}` : "",
    hsrPct > tolerance ? `high-speed running ${fmt(hsrPct)}` : "",
  ].filter(Boolean);
  if (over.length) {
    return {
      level: "over",
      distancePct,
      hsrPct,
      text:
        nextTag === "MD"
          ? `${day} went above plan: ${over.join(" and ")}. The match is next: keep the warm-up short and think about the minutes of the players who ran the most.`
          : `${day} went above plan: ${over.join(" and ")}. Next session${next}: use smaller pitches, cut the longest game and drop the counter-attack drills so the squad is fresh for the match.`,
    };
  }
  const under = [
    distancePct < -tolerance ? `total distance ${fmt(distancePct)}` : "",
    hsrPct < -tolerance ? `high-speed running ${fmt(hsrPct)}` : "",
  ].filter(Boolean);
  if (under.length) {
    const tooClose = nextTag === "MD-1" || nextTag === "MD";
    return {
      level: "under",
      distancePct,
      hsrPct,
      text: tooClose
        ? `${day} came in below plan: ${under.join(" and ")}. Do not chase it the day before the match — carry on as planned.`
        : `${day} came in below plan: ${under.join(" and ")}. Next session${next}: add one big-pitch game or 4–6 runs of 40 m at the end.`,
    };
  }
  return { level: "ok", distancePct, hsrPct, text: `${day} was on plan.` };
}

/* ------------------------------------------------------------------ */
/* Jump-test readiness                                                 */
/* ------------------------------------------------------------------ */

/** Default: flag tired legs when today's jump is more than 8% under baseline. */
export const CMJ_DROP_PCT = 8;
const BASELINE_DAYS = 30;

export interface DatedValue {
  date: string;
  value: number;
}

/**
 * Personal baseline before `date`: the average of the last 30 days when there
 * are at least two jumps in it, otherwise the average of his last three jumps.
 */
export function cmjBaseline(records: readonly DatedValue[], date: string): number | null {
  const before = records.filter((r) => r.date < date && r.value > 0).sort((a, b) => a.date.localeCompare(b.date));
  if (!before.length) return null;
  const recent = before.filter((r) => diffDays(r.date, date) <= BASELINE_DAYS);
  const pool = recent.length >= 2 ? recent : before.slice(-3);
  return +(pool.reduce((a, r) => a + r.value, 0) / pool.length).toFixed(1);
}

/** Signed change against baseline, one decimal (−9.4 = 9.4% lower). */
export function cmjChangePct(value: number, baseline: number): number {
  return baseline > 0 ? +(((value - baseline) / baseline) * 100).toFixed(1) : 0;
}

export function isCmjDrop(changePct: number, threshold = CMJ_DROP_PCT): boolean {
  return changePct < -threshold;
}

/** Morning comfort checks (1 = painful, 5 = no problem) flag at 2 or below. */
export const SCREEN_FLAG_AT = 2;

/* ------------------------------------------------------------------ */
/* Return to play                                                      */
/* ------------------------------------------------------------------ */

export interface RtpStage {
  index: number;
  /** The stage name stored on the medical record (unchanged from before). */
  key: string;
  name: string;
  short: string;
  status: BriefStatus;
  availability: Availability;
  /** What the head coach may do with him, in football language. */
  restriction: string;
  /** What must be true before moving to the next stage. */
  criteria: string[];
}

export type BriefStatus = "green" | "amber" | "red";

export const RTP_FLOW: RtpStage[] = [
  {
    index: 0, key: "Injury", name: "Medical care", short: "Medical", status: "red", availability: "injured",
    restriction: "With the medical staff. Not on the pitch.",
    criteria: ["Diagnosis confirmed", "Cleared by the medical staff to start running"],
  },
  {
    index: 1, key: "Rehabilitation", name: "Stage 1 · Gym and straight-line running", short: "Stage 1", status: "red", availability: "rehab",
    restriction: "Not in team training. Gym work and straight-line running only.",
    criteria: ["No pain in daily life or gym work", "Straight-line running with no reaction the next day", "Strength close to the other leg"],
  },
  {
    index: 2, key: "Individual Training", name: "Stage 2 · Football movements and ball work", short: "Stage 2", status: "red", availability: "individual",
    restriction: "Not in team training. Individual pitch work with the fitness coach: turns, passing, runs up to 75% of top speed.",
    criteria: ["Turning and cutting at speed with no pain", "Reached 75% of his top speed", "Passing and shooting with no reaction"],
  },
  {
    index: 3, key: "Partial Team Training", name: "Stage 3 · Team training without contact", short: "Stage 3", status: "amber", availability: "partial",
    restriction: "Warm-up, passing drills and neutral player in possession games. No contact, no small-sided games, no 11v11.",
    criteria: ["Two or three team sessions without contact, no reaction", "Reached 90% of his top speed", "Weekly high-speed running at 60% of a match or more"],
  },
  {
    index: 4, key: "Full Training", name: "Stage 4 · Full team training", short: "Stage 4", status: "amber", availability: "available",
    restriction: "Full training with contact. Not yet available for match selection.",
    criteria: ["Full contact training with no reaction", "Reached 95% of his top speed in training", "Weekly running close to the normal squad level"],
  },
  {
    index: 5, key: "Match Available", name: "Cleared for matches", short: "Cleared", status: "green", availability: "available",
    restriction: "Available for selection.",
    criteria: [],
  },
];

export const RTP_CLEARED = RTP_FLOW.length - 1;

/** Stage index of a medical record's stage name (unknown names count as cleared). */
export function rtpStageIndex(stage: string | undefined): number {
  const hit = RTP_FLOW.find((s) => s.key === stage);
  return hit ? hit.index : RTP_CLEARED;
}

export const rtpStage = (index: number): RtpStage =>
  RTP_FLOW[Math.max(0, Math.min(RTP_CLEARED, index))]!;

/* ------------------------------------------------------------------ */
/* Morning briefing                                                    */
/* ------------------------------------------------------------------ */

export type BriefFlagKind = "workload" | "wellness" | "sleep" | "soreness" | "fatigue" | "jump" | "screen";

export interface BriefFlag {
  kind: BriefFlagKind;
  /** Short fact for the fitness coach, e.g. "ACWR 1.52". */
  detail: string;
}

const FLAG_TEXT: Record<BriefFlagKind, { reason: string; restriction: string }> = {
  workload: { reason: "Big jump in work this week", restriction: "About 60–70% of the session; take him out of the last big game." },
  wellness: { reason: "Low morning wellness score", restriction: "Watch him in the warm-up; shorten his session if he looks flat." },
  sleep: { reason: "Slept badly", restriction: "Fewer repetitions in the hard drills." },
  soreness: { reason: "Sore muscles", restriction: "No flat-out sprints today; controlled intensity only." },
  fatigue: { reason: "Reports heavy fatigue", restriction: "Reduce his minutes in the main games." },
  jump: { reason: "Tired legs on the jump test", restriction: "Cut his sprints and jumps; less time in small-sided games." },
  screen: { reason: "Tight groin or hamstring on the morning check", restriction: "No max sprints or long shooting; physio check before training." },
};

export interface BriefOverride {
  status?: BriefStatus;
  note?: string;
}

export interface BriefInput {
  availability: Availability;
  /** Stage index of an open return-to-play case, or null when there is none. */
  rtpStage: number | null;
  /** The coach's own restriction text for the current return-to-play stage. */
  rtpRestriction?: string;
  flags: readonly BriefFlag[];
  override?: BriefOverride;
}

export interface BriefResult {
  status: BriefStatus;
  reasons: string[];
  restriction: string;
  /** True when the coach's own status replaced the automatic one. */
  overridden: boolean;
  /** True when the player cannot be set to green (injured, ill or stages 1–3). */
  locked: boolean;
}

/**
 * One player's line on the morning briefing.
 * Red = not in team training. Amber = trains with a restriction. Green = full.
 * A player who is injured, ill or in return-to-play stages 1–3 can never be
 * shown as green, whatever the coach selects.
 */
export function briefingStatus(input: BriefInput): BriefResult {
  const reasons: string[] = [];
  const restrictions: string[] = [];
  let status = "green" as BriefStatus;
  let locked = false;
  const raise = (s: BriefStatus) => {
    if (s === "red" || (s === "amber" && status === "green")) status = s;
  };

  if (input.availability === "ill") {
    raise("red");
    locked = true;
    reasons.push("Ill");
    restrictions.push("Not training today.");
  }

  if (input.rtpStage !== null && input.rtpStage < RTP_CLEARED) {
    const stage = rtpStage(input.rtpStage);
    raise(stage.status);
    if (input.rtpStage <= 3) locked = true;
    reasons.push(`Return to play — ${stage.short}`);
    restrictions.push(input.rtpRestriction?.trim() || stage.restriction);
  } else if (input.availability === "injured" || input.availability === "rehab") {
    raise("red");
    locked = true;
    reasons.push(input.availability === "injured" ? "Injured" : "In rehabilitation");
    restrictions.push("Not in team training.");
  } else if (input.availability === "individual") {
    raise("red");
    reasons.push("Individual programme");
    restrictions.push("Trains separately from the team today.");
  } else if (input.availability === "partial") {
    raise("amber");
    reasons.push("Modified training");
    restrictions.push("Joins part of the session only.");
  }

  for (const flag of input.flags) {
    const text = FLAG_TEXT[flag.kind];
    raise("amber");
    reasons.push(flag.detail ? `${text.reason} (${flag.detail})` : text.reason);
    if (!restrictions.includes(text.restriction)) restrictions.push(text.restriction);
  }

  let overridden = false;
  const o = input.override;
  if (o?.status && o.status !== status && !(locked && o.status === "green")) {
    status = o.status;
    overridden = true;
  }
  const note = o?.note?.trim();
  const restriction = note
    ? note
    : status === "green" && !restrictions.length
      ? "Full training."
      : restrictions.join(" ") || (status === "green" ? "Full training." : "See the fitness coach before training.");
  return { status, reasons, restriction, overridden, locked };
}

/* ------------------------------------------------------------------ */
/* Stored plan                                                         */
/* ------------------------------------------------------------------ */

export type PhaseKind = "off-season" | "pre-season" | "competition" | "congested" | "break" | "transition";

export const PHASE_KINDS: Array<{ id: PhaseKind; label: string; color: string }> = [
  { id: "off-season", label: "Off-season", color: "#64748b" },
  { id: "pre-season", label: "Pre-season", color: "#d97706" },
  { id: "competition", label: "Competition", color: "#0052B4" },
  { id: "congested", label: "Congested fixtures", color: "#dc2626" },
  { id: "break", label: "Break", color: "#0891b2" },
  { id: "transition", label: "Transition", color: "#7c3aed" },
];

export const phaseKind = (id: PhaseKind) => PHASE_KINDS.find((k) => k.id === id) ?? PHASE_KINDS[2]!;

export interface SeasonPhase {
  id: string;
  name: string;
  kind: PhaseKind;
  from: string;
  to: string;
  note?: string;
}

/** A training block of a few weeks with a weekly running budget per player. */
export interface MesoBlock {
  id: string;
  name: string;
  focus: string;
  from: string;
  to: string;
  weekly: LoadTriple;
}

export interface WeekPlan {
  blueprint: BlueprintId;
  /** Day tags the coach changed by hand, by date. */
  days?: Record<string, DayTag>;
}

export interface RtpDetail {
  /** Criteria ticked, as "stage:criterionIndex". */
  checks: string[];
  /** The coach's own restriction text per stage index. */
  restrictions: Record<string, string>;
  /** Date each stage was reached, by stage index. */
  reached: Record<string, string>;
}

export interface ScPlan {
  phases: SeasonPhase[];
  mesos: MesoBlock[];
  /** Weekly blueprint by the Monday of the week. */
  weeks: Record<string, WeekPlan>;
  /** Manual 90-minute match numbers by player id. */
  benchmarks: Record<string, Partial<MatchBenchmark>>;
  /** The coach's own day targets (share of a match). */
  dayTargets: Partial<Record<DayTag, DayPct>>;
  /** Return-to-play details by "playerId|injury start date". */
  rtp: Record<string, RtpDetail>;
  /** Briefing changes by date, then player id. */
  briefing: Record<string, Record<string, BriefOverride>>;
  /** Note for the head coach by date. */
  briefingNotes: Record<string, string>;
}

export function emptyScPlan(): ScPlan {
  return { phases: [], mesos: [], weeks: {}, benchmarks: {}, dayTargets: {}, rtp: {}, briefing: {}, briefingNotes: {} };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Accepts whatever the cloud or an old browser copy holds and returns a complete plan. */
export function normalizeScPlan(raw: unknown): ScPlan {
  const base = emptyScPlan();
  if (!isRecord(raw)) return base;
  const rec = <T,>(v: unknown, fallback: T): T => (isRecord(v) ? (v as T) : fallback);
  return {
    phases: Array.isArray(raw["phases"]) ? (raw["phases"] as SeasonPhase[]) : base.phases,
    mesos: Array.isArray(raw["mesos"]) ? (raw["mesos"] as MesoBlock[]) : base.mesos,
    weeks: rec(raw["weeks"], base.weeks),
    benchmarks: rec(raw["benchmarks"], base.benchmarks),
    dayTargets: rec(raw["dayTargets"], base.dayTargets),
    rtp: rec(raw["rtp"], base.rtp),
    briefing: rec(raw["briefing"], base.briefing),
    briefingNotes: rec(raw["briefingNotes"], base.briefingNotes),
  };
}

export const rtpKey = (playerId: string, from: string) => `${playerId}|${from}`;

export const emptyRtpDetail = (): RtpDetail => ({ checks: [], restrictions: {}, reached: {} });

/** The phase / block that covers a date (the latest one that starts on or before it). */
export function coveringRange<T extends { from: string; to: string }>(items: readonly T[], date: string): T | undefined {
  return [...items]
    .filter((i) => i.from <= date && date <= i.to)
    .sort((a, b) => b.from.localeCompare(a.from))[0];
}
