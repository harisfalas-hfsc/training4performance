/**
 * Season plan, match-day targets, morning briefing, readiness and return to play
 * — the part of the workspace that connects planning to what already exists.
 *
 * One truth per number, nothing duplicated:
 *  - training load / ACWR      → the load model (performance.ts), never here
 *  - match-day tag of a day    → the session's own "Match-day cycle" label
 *  - jump and comfort checks   → fitness test records (testing.ts)
 *  - gym sessions              → manual RPE entries (count into load as before)
 *  - return-to-play stage      → the player's injury record + availability
 *  - alert limits              → the coach's alert settings (alerts-config.ts)
 */
import {
  addMedicalEvent,
  addSession,
  bulkRpeEntries,
  gpsHistory,
  medicalEvents,
  players,
  removeRpeEntries,
  rpeEntries,
  scPlan,
  sessionCalendar,
  subscribeData,
  today,
  updateMedicalEvent,
  updatePlayer,
  updateScPlan,
  type MedicalEvent,
  type Player,
  type Session,
} from "@/data/performance";
import { SESSION_TYPES } from "@/data/presets";
import { addTestRecord, playerRecords } from "@/data/testing";
import { evaluateAlerts, loadAlertSettings, type RuleId } from "@/data/alerts-config";
import {
  POSITION_REFERENCE,
  RTP_CLEARED,
  SCREEN_FLAG_AT,
  addDays,
  blueprintOf,
  briefingStatus,
  buildWeek,
  cmjBaseline,
  cmjChangePct,
  compensation,
  coveringRange,
  dayTargetFor,
  diffDays,
  emptyRtpDetail,
  isCmjDrop,
  mdTagFor,
  parseMdTag,
  resolveBenchmark,
  rtpKey,
  rtpStage,
  rtpStageIndex,
  tagLabel,
  targetMetres,
  weekDates,
  weekStart,
  type BlueprintId,
  type BriefFlag,
  type BriefFlagKind,
  type BriefOverride,
  type BriefResult,
  type Compensation,
  type DayPct,
  type DayTag,
  type DayTarget,
  type LoadTriple,
  type MatchBenchmark,
  type MesoBlock,
  type ResolvedBenchmark,
  type RtpDetail,
  type SeasonPhase,
} from "@/lib/periodization";

/* ------------------------------------------------------------------ */
/* Cache — cleared on every data change                                */
/* ------------------------------------------------------------------ */

const cache = new Map<string, unknown>();
subscribeData(() => cache.clear());

function memo<T>(key: string, build: () => T): T {
  if (cache.has(key)) return cache.get(key) as T;
  const value = build();
  cache.set(key, value);
  return value;
}

const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/* ------------------------------------------------------------------ */
/* Matches and day tags                                                */
/* ------------------------------------------------------------------ */

export function isMatchSession(s: Session): boolean {
  if (parseMdTag(s.label) === "MD") return true;
  return SESSION_TYPES.find((t) => t.name === s.type)?.kind === "game";
}

/** Every match day on the calendar, oldest first. */
export function matchDates(): string[] {
  return memo("matchDates", () =>
    [...new Set(sessionCalendar.filter(isMatchSession).map((s) => s.date))].sort(),
  );
}

export const sessionsOn = (date: string) => sessionCalendar.filter((s) => s.date === date);

/** Planned week (blueprint + hand changes) for the Monday `start`, or null. */
function plannedWeek(start: string): Map<string, DayTag> | null {
  const plan = scPlan.weeks[start];
  if (!plan) return null;
  const map = new Map<string, DayTag>();
  for (const d of buildWeek(start, plan.blueprint, matchDates())) map.set(d.date, d.tag);
  for (const [date, tag] of Object.entries(plan.days ?? {})) map.set(date, tag);
  return map;
}

/**
 * The match-day tag of a date. The session's own label wins, then the planned
 * week, then the automatic count from the matches on the calendar.
 */
export function tagForDate(date: string): DayTag | null {
  return memo(`tag:${date}`, () => {
    const sessions = sessionsOn(date);
    if (sessions.some(isMatchSession)) return "MD";
    for (const s of sessions) {
      const tag = parseMdTag(s.label);
      if (tag) return tag;
    }
    const planned = plannedWeek(weekStart(date))?.get(date);
    if (planned) return planned;
    const auto = mdTagFor(date, matchDates());
    if (auto) return auto;
    return sessions.length ? "TRAINING" : null;
  });
}

export const weekMultiplier = (date: string) => {
  const plan = scPlan.weeks[weekStart(date)];
  return plan ? blueprintOf(plan.blueprint).multiplier : 1;
};

export const dayTarget = (tag: DayTag): DayTarget => dayTargetFor(tag, scPlan.dayTargets);

/* ------------------------------------------------------------------ */
/* Match benchmarks                                                    */
/* ------------------------------------------------------------------ */

export function benchmarkFor(player: Player): ResolvedBenchmark {
  return memo(`bench:${player.id}`, () =>
    resolveBenchmark(player, players, gpsHistory, matchDates(), scPlan.benchmarks[player.id]),
  );
}

/** Average 90-minute numbers of the outfield squad — the base for team targets. */
export function squadBenchmark(): LoadTriple {
  return memo("squadBench", () => {
    const outfield = players.filter((p) => p.position !== "GK").map(benchmarkFor);
    if (!outfield.length) {
      const ref = POSITION_REFERENCE.CM;
      return { distance: ref.distance, hsr: ref.hsr, sprint: ref.sprint };
    }
    const mean = (pick: (b: ResolvedBenchmark) => number) =>
      Math.round(outfield.reduce((a, b) => a + pick(b), 0) / outfield.length);
    return { distance: mean((b) => b.distance), hsr: mean((b) => b.hsr), sprint: mean((b) => b.sprint) };
  });
}

/* ------------------------------------------------------------------ */
/* Planned vs designed vs actual                                       */
/* ------------------------------------------------------------------ */

/** Squad average of what the GPS recorded that day (per player), or null. */
export function squadActual(date: string): (LoadTriple & { players: number }) | null {
  return memo(`actual:${date}`, () => {
    const rows = gpsHistory.filter((g) => g.date === date && g.minutes > 0);
    if (!rows.length) return null;
    const mean = (pick: (r: (typeof rows)[number]) => number) =>
      Math.round(rows.reduce((a, r) => a + pick(r), 0) / rows.length);
    return {
      distance: mean((r) => r.distance),
      hsr: mean((r) => r.hsr),
      sprint: mean((r) => r.sprint),
      players: new Set(rows.map((r) => r.playerId)).size,
    };
  });
}

/** Running estimated by the Training Designer for the drills of the day, or null. */
export function designedFor(date: string): LoadTriple | null {
  const items = sessionsOn(date).flatMap((s) => s.plan ?? []).filter((i) => i.pitchLoad);
  if (!items.length) return null;
  return {
    distance: Math.round(items.reduce((a, i) => a + (i.pitchLoad?.estDistanceM ?? 0), 0)),
    hsr: Math.round(items.reduce((a, i) => a + (i.pitchLoad?.estHsrM ?? 0), 0)),
    sprint: Math.round(items.reduce((a, i) => a + (i.pitchLoad?.estSprintM ?? 0), 0)),
  };
}

export interface DayPlan {
  date: string;
  tag: DayTag | null;
  target: DayTarget | null;
  /** Team-average target in metres per player. */
  targetM: LoadTriple | null;
  designed: LoadTriple | null;
  actual: (LoadTriple & { players: number }) | null;
  sessions: Session[];
}

export function dayPlan(date: string): DayPlan {
  const tag = tagForDate(date);
  const target = tag ? dayTarget(tag) : null;
  return {
    date,
    tag,
    target,
    targetM: target && tag !== "OFF" ? targetMetres(target, squadBenchmark(), tag === "MD" ? 1 : weekMultiplier(date)) : null,
    designed: designedFor(date),
    actual: squadActual(date),
    sessions: sessionsOn(date),
  };
}

const addTriple = (a: LoadTriple, b: LoadTriple | null): LoadTriple =>
  b ? { distance: a.distance + b.distance, hsr: a.hsr + b.hsr, sprint: a.sprint + b.sprint } : a;

/** The next day after `date` (within a week) that has training planned. */
function nextTrainingTag(date: string): DayTag | null {
  for (let i = 1; i <= 7; i++) {
    const tag = tagForDate(addDays(date, i));
    if (tag && tag !== "OFF") return tag;
  }
  return null;
}

export interface DayReview extends Compensation {
  date: string;
  tag: DayTag;
}

/** How one day's GPS compared with its target, or null without both. */
export function reviewDay(date: string): DayReview | null {
  const d = dayPlan(date);
  if (!d.tag || d.tag === "OFF" || d.tag === "MD" || !d.targetM || !d.actual) return null;
  return { date, tag: d.tag, ...compensation(d.tag, d.targetM, d.actual, nextTrainingTag(date)) };
}

/** The most recent training day (today or the three days before) with GPS to review. */
export function latestReview(asOf: string = today): DayReview | null {
  for (let i = 0; i <= 3; i++) {
    const review = reviewDay(addDays(asOf, -i));
    if (review) return review;
  }
  return null;
}

export interface WeekSummary {
  start: string;
  blueprint: BlueprintId | null;
  days: DayPlan[];
  /** The week's running budget per player: the training block's, else the sum of the day targets. */
  budget: LoadTriple;
  budgetSource: "block" | "days";
  block: MesoBlock | undefined;
  phase: SeasonPhase | undefined;
  designed: LoadTriple;
  actual: LoadTriple;
  /** Days of the week that already have GPS. */
  daysWithGps: number;
  reviews: DayReview[];
}

export function weekSummary(start: string): WeekSummary {
  const days = weekDates(start).map(dayPlan);
  const zero: LoadTriple = { distance: 0, hsr: 0, sprint: 0 };
  // Matches are played, not planned by the staff: keep them out of the training budget.
  const training = days.filter((d) => d.tag !== "MD");
  const dayBudget = training.reduce((a, d) => addTriple(a, d.targetM), zero);
  const block = coveringRange(scPlan.mesos, start);
  const hasBlockBudget = Boolean(block && (block.weekly.distance || block.weekly.hsr || block.weekly.sprint));
  return {
    start,
    blueprint: scPlan.weeks[start]?.blueprint ?? null,
    days,
    budget: hasBlockBudget && block ? block.weekly : dayBudget,
    budgetSource: hasBlockBudget ? "block" : "days",
    block,
    phase: coveringRange(scPlan.phases, start),
    designed: training.reduce((a, d) => addTriple(a, d.designed), zero),
    actual: training.reduce((a, d) => addTriple(a, d.actual), zero),
    daysWithGps: training.filter((d) => d.actual).length,
    reviews: days.map((d) => reviewDay(d.date)).filter((r): r is DayReview => r !== null),
  };
}

/* ------------------------------------------------------------------ */
/* Plan edits                                                          */
/* ------------------------------------------------------------------ */

export function savePhase(input: Omit<SeasonPhase, "id"> & { id?: string }) {
  return updateScPlan((plan) => {
    const phase: SeasonPhase = { ...input, id: input.id ?? newId("ph") };
    const i = plan.phases.findIndex((p) => p.id === phase.id);
    if (i >= 0) plan.phases[i] = phase;
    else plan.phases.push(phase);
    plan.phases.sort((a, b) => a.from.localeCompare(b.from));
  });
}

export const removePhase = (id: string) =>
  updateScPlan((plan) => {
    plan.phases = plan.phases.filter((p) => p.id !== id);
  });

export function saveMeso(input: Omit<MesoBlock, "id"> & { id?: string }) {
  return updateScPlan((plan) => {
    const block: MesoBlock = { ...input, id: input.id ?? newId("mb") };
    const i = plan.mesos.findIndex((m) => m.id === block.id);
    if (i >= 0) plan.mesos[i] = block;
    else plan.mesos.push(block);
    plan.mesos.sort((a, b) => a.from.localeCompare(b.from));
  });
}

export const removeMeso = (id: string) =>
  updateScPlan((plan) => {
    plan.mesos = plan.mesos.filter((m) => m.id !== id);
  });

/** Choose (or clear with null) the blueprint of a week. Hand changes to days are reset. */
export const setWeekBlueprint = (start: string, blueprint: BlueprintId | null) =>
  updateScPlan((plan) => {
    if (blueprint) plan.weeks[start] = { blueprint };
    else delete plan.weeks[start];
  });

/** Change one day of a planned week by hand. */
export const setPlannedDayTag = (date: string, tag: DayTag) =>
  updateScPlan((plan) => {
    const start = weekStart(date);
    const week = plan.weeks[start] ?? { blueprint: "one-game" as BlueprintId };
    week.days = { ...(week.days ?? {}), [date]: tag };
    plan.weeks[start] = week;
  });

/** Manual 90-minute numbers for a player; null goes back to automatic. */
export const setBenchmark = (playerId: string, value: Partial<MatchBenchmark> | null) =>
  updateScPlan((plan) => {
    if (value) plan.benchmarks[playerId] = value;
    else delete plan.benchmarks[playerId];
  });

/** The coach's own share-of-match targets for a day type; null restores the default. */
export const setDayTargetPct = (tag: DayTag, value: DayPct | null) =>
  updateScPlan((plan) => {
    if (value) plan.dayTargets[tag] = value;
    else delete plan.dayTargets[tag];
  });

/** Adds a match to the calendar (the calendar is the only list of matches). */
export function addMatch(date: string, opponent: string) {
  if (sessionsOn(date).some(isMatchSession)) return false;
  const preset = SESSION_TYPES.find((t) => t.name === "GAME");
  const created = addSession({
    date,
    label: "MD",
    title: opponent.trim() ? `vs ${opponent.trim()}` : "GAME",
    type: "GAME",
    blockNames: [...(preset?.blocks ?? [])],
    durationMin: preset?.defaultMinutes ?? 95,
    plannedRpe: preset?.defaultRpe ?? 9,
    objective: "Competitive match",
    drills: [],
    plan: [],
    status: "scheduled",
  });
  return Boolean(created);
}

/**
 * Puts the planned week on the calendar. Only empty days get a session —
 * a day that already has one is never touched.
 */
export function applyWeekToCalendar(start: string): { created: number; kept: number } {
  let created = 0;
  let kept = 0;
  for (const date of weekDates(start)) {
    const tag = tagForDate(date);
    if (!tag || tag === "OFF" || tag === "MD") continue;
    if (sessionsOn(date).length) {
      kept++;
      continue;
    }
    const target = dayTarget(tag);
    const preset = SESSION_TYPES.find((t) => t.name === target.sessionType) ?? SESSION_TYPES[0]!;
    const ok = addSession({
      date,
      label: tagLabel(tag),
      title: target.focus,
      type: preset.name,
      blockNames: [...preset.blocks],
      durationMin: target.maxMinutes,
      plannedRpe: target.plannedRpe,
      objective: target.rules[0] ?? target.focus,
      drills: [],
      plan: [],
      status: "scheduled",
    });
    if (!ok) break;
    created++;
  }
  return { created, kept };
}

/* ------------------------------------------------------------------ */
/* Jump test, comfort checks and gym                                   */
/* ------------------------------------------------------------------ */

export interface JumpRow {
  value: number | null;
  baseline: number | null;
  changePct: number | null;
  flagged: boolean;
}

export function jumpRow(playerId: string, date: string = today): JumpRow {
  const jumps = playerRecords(playerId, "cmj");
  const todays = jumps.filter((r) => r.date === date).slice(-1)[0];
  const baseline = cmjBaseline(jumps, date);
  const changePct = todays && baseline !== null ? cmjChangePct(todays.value, baseline) : null;
  return {
    value: todays?.value ?? null,
    baseline,
    changePct,
    flagged: changePct !== null && isCmjDrop(changePct, loadAlertSettings().thresholds.cmjDropPct),
  };
}

export const saveJump = (playerId: string, value: number, date: string = today) =>
  addTestRecord({ playerId, testId: "cmj", date, value, source: "manual" });

export const SCREEN_TESTS = [
  { id: "groinCheck", label: "Groin" },
  { id: "hamstringCheck", label: "Hamstring" },
] as const;
export type ScreenTestId = (typeof SCREEN_TESTS)[number]["id"];

export function screenValue(playerId: string, testId: ScreenTestId, date: string = today): number | null {
  return playerRecords(playerId, testId).filter((r) => r.date === date).slice(-1)[0]?.value ?? null;
}

export const saveScreen = (playerId: string, testId: ScreenTestId, value: number, date: string = today) =>
  addTestRecord({ playerId, testId, date, value, source: "manual" });

export const GYM_PREFIX = "GYM · ";
export const GYM_FOCUSES = [
  "Activation",
  "Lower-body strength",
  "Upper body & core",
  "Power",
  "Hamstring (eccentric)",
  "Injury prevention",
] as const;

export interface GymGroup {
  block: string;
  focus: string;
  rpe: number;
  minutes: number;
  playerIds: string[];
}

/** Gym sessions logged for a day, grouped by focus. */
export function gymGroups(date: string = today): GymGroup[] {
  const groups = new Map<string, GymGroup>();
  for (const r of rpeEntries) {
    if (r.date !== date || !r.block.startsWith(GYM_PREFIX)) continue;
    const g = groups.get(r.block) ?? { block: r.block, focus: r.block.slice(GYM_PREFIX.length), rpe: r.rpe, minutes: r.minutes, playerIds: [] };
    g.playerIds.push(r.playerId);
    groups.set(r.block, g);
  }
  return [...groups.values()];
}

/** Logs a gym session as manual RPE entries, so it counts into training load like any other work. */
export const logGym = (date: string, focus: string, playerIds: string[], rpe: number, minutes: number) =>
  bulkRpeEntries(date, `${GYM_PREFIX}${focus}`, playerIds, rpe, minutes);

export const removeGym = (date: string, block: string) => removeRpeEntries(date, block);

/* ------------------------------------------------------------------ */
/* Return to play                                                      */
/* ------------------------------------------------------------------ */

export interface RtpCase {
  player: Player;
  event: MedicalEvent;
  stageIndex: number;
  detail: RtpDetail;
  daysOut: number;
}

/** Each player's latest injury that is not yet cleared for matches. */
export function openRtpCases(): RtpCase[] {
  const out: RtpCase[] = [];
  for (const player of players) {
    const event = medicalEvents
      .filter((m) => m.playerId === player.id && m.type === "Injury")
      .sort((a, b) => b.from.localeCompare(a.from))[0];
    if (!event) continue;
    const stageIndex = rtpStageIndex(event.stage);
    if (stageIndex >= RTP_CLEARED) continue;
    // A record with an end date that has passed is history, not an open case —
    // whatever stage was left on it. Open cases keep the end date empty.
    if (event.to && event.to <= today) continue;
    out.push({
      player,
      event,
      stageIndex,
      detail: scPlan.rtp[rtpKey(player.id, event.from)] ?? emptyRtpDetail(),
      daysOut: Math.max(0, diffDays(event.from, today)),
    });
  }
  return out.sort((a, b) => a.stageIndex - b.stageIndex || b.daysOut - a.daysOut);
}

export const openRtpCase = (playerId: string) => openRtpCases().find((c) => c.player.id === playerId);

export function startRtpCase(playerId: string, area: string, from: string, notes: string) {
  if (medicalEvents.some((m) => m.playerId === playerId && m.from === from)) return false;
  addMedicalEvent({ playerId, type: "Injury", area, from, to: "", daysLost: 0, notes, stage: rtpStage(0).key });
  if (!medicalEvents.some((m) => m.playerId === playerId && m.from === from)) return false;
  updatePlayer(playerId, { availability: rtpStage(0).availability });
  updateScPlan((plan) => {
    plan.rtp[rtpKey(playerId, from)] = { ...emptyRtpDetail(), reached: { "0": from } };
  });
  return true;
}

/**
 * Moves a case to another stage. The injury record, the player's availability
 * and the briefing all follow from this one change.
 */
export function setRtpStage(playerId: string, from: string, index: number) {
  const stage = rtpStage(index);
  const cleared = stage.index >= RTP_CLEARED;
  const ok = updateMedicalEvent(playerId, from, {
    stage: stage.key,
    ...(cleared ? { to: today, daysLost: Math.max(0, diffDays(from, today)) } : { to: "" }),
  });
  if (!ok) return false;
  updatePlayer(playerId, { availability: stage.availability });
  updateScPlan((plan) => {
    const key = rtpKey(playerId, from);
    const detail = plan.rtp[key] ?? emptyRtpDetail();
    detail.reached = { ...detail.reached, [String(stage.index)]: today };
    plan.rtp[key] = detail;
  });
  return true;
}

export const toggleRtpCheck = (playerId: string, from: string, check: string) =>
  updateScPlan((plan) => {
    const key = rtpKey(playerId, from);
    const detail = plan.rtp[key] ?? emptyRtpDetail();
    detail.checks = detail.checks.includes(check) ? detail.checks.filter((c) => c !== check) : [...detail.checks, check];
    plan.rtp[key] = detail;
  });

export const setRtpRestriction = (playerId: string, from: string, stageIndex: number, text: string) =>
  updateScPlan((plan) => {
    const key = rtpKey(playerId, from);
    const detail = plan.rtp[key] ?? emptyRtpDetail();
    detail.restrictions = { ...detail.restrictions, [String(stageIndex)]: text };
    plan.rtp[key] = detail;
  });

export interface RtpRunning {
  /** Top speed in the last 14 days as a share of his best. */
  speedPct: number;
  topSpeed: number;
  /** High-speed running of the last 7 days as a share of one match. */
  hsrPct: number;
  hsr7: number;
}

/** What the GPS says about a player coming back: speed reached and weekly running. */
export function rtpRunning(player: Player): RtpRunning {
  const bench = benchmarkFor(player);
  const rows = gpsHistory.filter((g) => g.playerId === player.id);
  const topSpeed = rows.filter((g) => g.date >= addDays(today, -13)).reduce((a, r) => Math.max(a, r.maxSpeed || 0), 0);
  const hsr7 = rows.filter((g) => g.date >= addDays(today, -6)).reduce((a, r) => a + (r.hsr || 0), 0);
  return {
    topSpeed: +topSpeed.toFixed(1),
    speedPct: bench.maxSpeed > 0 ? Math.round((topSpeed / bench.maxSpeed) * 100) : 0,
    hsr7: Math.round(hsr7),
    hsrPct: bench.hsr > 0 ? Math.round((hsr7 / bench.hsr) * 100) : 0,
  };
}

/* ------------------------------------------------------------------ */
/* Morning briefing                                                    */
/* ------------------------------------------------------------------ */

/**
 * Alerts that put a restriction on the head coach's sheet. Kept deliberately
 * short so the sheet stays credible: a single poor night or a mild weekly rise
 * stays in Wellness & alerts for the fitness coach and does not restrict a player.
 */
const FLAG_OF_RULE: Partial<Record<RuleId, BriefFlagKind>> = {
  acwrHigh: "workload",
  loadJump: "workload",
  wellness: "wellness",
  soreness: "soreness",
  fatigue: "fatigue",
  cmjDrop: "jump",
};

export interface BriefRow extends BriefResult {
  player: Player;
  rtp: RtpCase | undefined;
  override: BriefOverride | undefined;
}

/** Today's line for every player, worst first. Uses the coach's own alert limits. */
export function briefingRows(): BriefRow[] {
  const settings = loadAlertSettings();
  const enabled: RuleId[] = settings.enabled.includes("cmjDrop") ? settings.enabled : [...settings.enabled, "cmjDrop"];
  const alerts = evaluateAlerts(settings.thresholds, enabled);
  const cases = openRtpCases();
  const rank = { red: 0, amber: 1, green: 2 } as const;
  return players
    .map((player): BriefRow => {
      const flags: BriefFlag[] = [];
      for (const a of alerts) {
        if (a.player.id !== player.id) continue;
        const kind = FLAG_OF_RULE[a.ruleId];
        if (!kind || flags.some((f) => f.kind === kind)) continue;
        // A weekly rise only restricts a player once it is flagged as critical.
        if (a.ruleId === "loadJump" && a.severity !== "critical") continue;
        flags.push({ kind, detail: a.ruleId === "acwrHigh" ? `ACWR ${a.value}` : a.value });
      }
      const tight = SCREEN_TESTS.map((t) => ({ t, v: screenValue(player.id, t.id) })).filter(
        (x) => x.v !== null && x.v <= SCREEN_FLAG_AT,
      );
      if (tight.length) flags.push({ kind: "screen", detail: tight.map((x) => `${x.t.label.toLowerCase()} ${x.v}/5`).join(", ") });
      const rtp = cases.find((c) => c.player.id === player.id);
      const override = scPlan.briefing[today]?.[player.id];
      const custom = rtp?.detail.restrictions[String(rtp.stageIndex)];
      return {
        player,
        rtp,
        override,
        ...briefingStatus({
          availability: player.availability,
          rtpStage: rtp ? rtp.stageIndex : null,
          ...(custom ? { rtpRestriction: custom } : {}),
          flags,
          ...(override ? { override } : {}),
        }),
      };
    })
    .sort((a, b) => rank[a.status] - rank[b.status] || a.player.number - b.player.number);
}

/** The coach's own status / instruction for a player today; null removes it. */
export const setBriefOverride = (playerId: string, value: BriefOverride | null, date: string = today) =>
  updateScPlan((plan) => {
    const day = { ...(plan.briefing[date] ?? {}) };
    if (value && (value.status || value.note?.trim())) day[playerId] = value;
    else delete day[playerId];
    // Briefings are daily: keep the last two weeks only.
    const keepFrom = addDays(date, -14);
    for (const key of Object.keys(plan.briefing)) if (key < keepFrom) delete plan.briefing[key];
    for (const key of Object.keys(plan.briefingNotes)) if (key < keepFrom) delete plan.briefingNotes[key];
    if (Object.keys(day).length) plan.briefing[date] = day;
    else delete plan.briefing[date];
  });

export const setBriefNote = (text: string, date: string = today) =>
  updateScPlan((plan) => {
    if (text.trim()) plan.briefingNotes[date] = text;
    else delete plan.briefingNotes[date];
  });
