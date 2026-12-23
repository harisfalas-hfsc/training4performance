/**
 * Central connected data model for T4P (Training 4 Performance).
 *
 * The squad, GPS sessions and physical tests are created by the coach.
 * Empty by default — coaches create their own team, squad and data.
 * Everything the staff adds afterwards (new players, transfers out, new training
 * days, manual GPS/RPE entries, new test rounds) is layered on top and persisted
 * in the browser, so the whole platform stays editable and connected.
 */

import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { guardDemo, guardWrite } from "@/lib/access";
import { getWorkspaceScope, subscribeWorkspaceScope } from "@/lib/workspace-scope";

import { emptyScPlan, normalizeScPlan, type ScPlan } from "@/lib/periodization";

export type Position = "GK" | "CB" | "FB" | "CM" | "AM" | "W" | "ST";

export type TrainingStatus =
  | "Full Training"
  | "Partial Training"
  | "Individual Training"
  | "Rehabilitation"
  | "Modified Training"
  | "Did Not Train"
  | "Injured"
  | "Ill";

export type Availability = "available" | "partial" | "individual" | "rehab" | "injured" | "ill";

export interface Team {
  id: string;
  name: string;
  club: string;
  season: string;
  competition: string;
  ageGroup: string;
  gender: string;
  headCoach: string;
  fitnessCoach: string;
  /** Set once the coach has completed team setup. */
  configured?: boolean;
  createdAt?: string;
}

/** One workspace = one team. A second team needs a second account/subscription. */
export const MAX_TEAMS_PER_ACCOUNT = 1;
/** Squad size is unlimited (0 = no cap). */
export const MAX_PLAYERS_PER_SQUAD = 0;


export interface Player {
  id: string;
  firstName: string;
  lastName: string;
  dob: string;
  position: Position;
  dominantLeg: "Right" | "Left";
  nationality: string;
  number: number;
  heightCm: number;
  weightKg: number;
  bodyFat: number;
  availability: Availability;
  note?: string | undefined;
}

export interface TestResult {
  date: string;
  cmj: number;
  sprint10: number;
  sprint30: number;
  maxSpeed: number;
  yoyo: number;
}

export interface GpsDay {
  date: string;
  playerId: string;
  minutes: number;
  distance: number;
  hsr: number;
  sprint: number;
  maxSpeed: number;
  accel: number;
  decel: number;
  rpe: number;
  status: TrainingStatus;
  /** Real workbook extras */
  category?: string;
  jumps?: number;
  energy?: number;
  avgSpeed?: number;
  sprintEvents?: number;
  /** Club-specific KPIs kept exactly as they came out of the coach's own export. */
  extra?: Record<string, number>;
  /** Original column labels for the custom KPIs above. */
  extraLabels?: Record<string, string>;
}

export interface Drill {
  id: string;
  name: string;
  categories: string[];
  intensity: "Low" | "Moderate" | "High";
  rpe: number;
  duration: string;
  area: string;
  players: number;
}

/** Ordered parts of a training day. */
export const TRAINING_BLOCKS = [
  "Warm-up",
  "Activation / Prehab",
  "Strength room",
  "Technical",
  "Tactical",
  "Conditioning",
  "Speed & power",
  "Small-sided games",
  "Set pieces",
  "Cool-down / Recovery",
] as const;
/** A block name is free text — the presets are only defaults. */
export type TrainingBlock = string;

export const TRAINING_LOCATIONS = ["Pitch", "Gym", "Pool", "Indoor", "Classroom"] as const;
export type TrainingLocation = (typeof TRAINING_LOCATIONS)[number];

export type SessionStatus = "scheduled" | "pending" | "completed";

/** Strength prescription attached to a gym exercise. */
export interface StrengthSet {
  sets: number;
  reps: number;
  weightKg?: number;
  intensityPct?: number;
  restSec: number;
  tempo?: string;
}

export interface SessionPlanItem {
  drill: string;
  purpose: string;
  durationMin: number;
  rpe: number;
  /** RPE actually reported after the session (manual load entry when there is no GPS). */
  actualRpe?: number;
  /** Searchable labels, e.g. "Rondo 5v2", "Passing drill", "Bulgarian split squat". */
  tags?: string[];


  block?: TrainingBlock;
  location?: TrainingLocation;
  notes?: string;
  /** Gym prescription (strength blocks). */
  strength?: StrengthSet;
  /** Serialized tactics-board drawing for this drill. */
  drawing?: string;
  /** Pre-session pitch dimensions & estimated running load (Dello Iacono model). */
  pitchLoad?: {
    lengthM: number;
    widthM: number;
    areaPerPlayer: number;
    estHsrM: number | null;
    estSprintM: number | null;
    estDistanceM: number;
  };
}

export interface Session {
  id: string;
  date: string;
  label: string;
  title: string;
  durationMin: number;
  objective: string;
  plannedRpe: number;
  actualRpe?: number;
  drills: string[];
  /** Drill-by-drill plan of the day (parts of training). */
  plan?: SessionPlanItem[];
  group?: string;
  status?: SessionStatus;
  favorite?: boolean;
  /** Session type preset name, e.g. "FULL TRAINING", "STRENGTH TRAINING". */
  type?: string;
  /** Ordered, renamable blocks of the day. */
  blockNames?: string[];
}



export interface MedicalEvent {
  playerId: string;
  type: "Injury" | "Illness";
  area: string;
  from: string;
  to: string;
  daysLost: number;
  notes: string;
  stage: string;
}

export const team: Team = {
  id: "team-unassigned",
  name: "",
  club: "",
  season: "",
  competition: "",
  ageGroup: "Senior",
  gender: "Male",
  headCoach: "",
  fitnessCoach: "",
};

export const squadName = "Squad";

/* ------------------------------------------------------------------ */
/* No seed data — every workspace starts empty                         */
/* ------------------------------------------------------------------ */

function seedPlayers(): Player[] {
  return [];
}

function seedGps(): GpsDay[] {
  return [];
}

/** The real calendar day. */
export const today = new Date().toISOString().slice(0, 10);

function seedSessions(): Session[] {
  return [];
}

/* ------------------------------------------------------------------ */
/* Live, mutable, persisted store                                      */
/* ------------------------------------------------------------------ */

export interface ManualTest {
  id: string;
  playerId: string;
  round: string;
  date: string;
  test: string;
  value: number;
}

/** One GPS record for ONE block (part) of one training day, for one athlete. */
export interface GpsBlockRow {
  date: string;
  playerId: string;
  /** Block name inside the session, e.g. "BLOCK 2" or "SSG 4v4". */
  block: string;
  minutes: number;
  distance: number;
  hsr: number;
  sprint: number;
  maxSpeed: number;
  accel: number;
  decel: number;
  jumps?: number;
  energy?: number;
  avgSpeed?: number;
  sprintEvents?: number;
  extra?: Record<string, number>;
  extraLabels?: Record<string, string>;
}

/**
 * Manual session-RPE load for work that has NO GPS file (strength, indoor,
 * pool, rehab, classroom). Load = RPE (0-10) x minutes, in AU.
 */
export interface RpeEntry {
  id: string;
  date: string;
  playerId: string;
  /** Block name inside the session. Empty string = whole training. */
  block: string;
  rpe: number;
  minutes: number;
  note?: string;
}

export const players: Player[] = [];
export const gpsHistory: GpsDay[] = [];
export const gpsBlocks: GpsBlockRow[] = [];
export const rpeEntries: RpeEntry[] = [];
export const sessionCalendar: Session[] = [];
export const manualTests: ManualTest[] = [];
export const medicalEvents: MedicalEvent[] = [];
/** Season plan, weekly blueprints, match benchmarks, return-to-play details and briefing notes. */
export const scPlan: ScPlan = emptyScPlan();
/**
 * False until the plan has been loaded from the cloud (or edited here), so an
 * old browser copy that never knew about the plan cannot overwrite it.
 */
let scPlanKnown = false;
export const isScPlanKnown = () => scPlanKnown;

function replaceScPlan(next: ScPlan) {
  for (const key of Object.keys(scPlan)) delete (scPlan as unknown as Record<string, unknown>)[key];
  Object.assign(scPlan, next);
}

export interface WorkspaceData {
  team: Team;
  players: Player[];
  sessions: Session[];
  gpsHistory: GpsDay[];
  gpsBlocks: GpsBlockRow[];
  rpeEntries: RpeEntry[];
  manualTests: ManualTest[];
  medicalEvents: MedicalEvent[];
  scPlan?: ScPlan;
}

// v5 permanently invalidates every earlier browser workspace. Never recover
// retired uploaded, seeded, demo, or reference data from older stores.
const STORAGE_KEY = "t4p.data.v5";

if (typeof window !== "undefined") {
  const retiredDataPrefixes = [
    "t4p.data.",
    "t4p.tests.",
    "t4p.testrecords.",
    "t4p.customtests.",
    "t4p.library.",
    "t4p.gpsTemplates.",
    "t4p.alerts.",
    "t4p.purge.",
  ];
  Object.keys(window.localStorage).forEach((key) => {
    if (retiredDataPrefixes.some((prefix) => key.startsWith(prefix))) window.localStorage.removeItem(key);
  });
}
const listeners = new Set<() => void>();
let version = 0;

export function subscribeData(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function persist() {
  // Account records persist to the cloud only; demo records are memory-only.
}

function emit() {
  version++;
  persist();
  listeners.forEach((l) => l());
}

/**
 * GPS training-load provider. The load-model bridge registers a function here so
 * the coach's chosen formula (KPIs + weights) becomes the single source of truth
 * for load, ACWR, monotony and strain everywhere — GPS reports, analytics, the
 * player profile, the dashboard and the report engine.
 */
type GpsRowLoadFn = (row: GpsDay) => number;
let gpsRowLoadProvider: GpsRowLoadFn | null = null;
export function registerGpsLoadProvider(fn: GpsRowLoadFn | null) {
  gpsRowLoadProvider = fn;
}
/** Lets the load-model bridge push model changes to performance subscribers. */
export function notifyDataChange() {
  emit();
}
/** Per-row GPS training load (AU) — the configured model, or s-RPE fallback. */
export function gpsRowLoad(r: GpsDay): number {
  return gpsRowLoadProvider ? gpsRowLoadProvider(r) : (r.rpe || 0) * (r.minutes || 0);
}

export function workspaceSnapshot(): WorkspaceData {
  return {
    team: { ...team },
    players: players.map((player) => ({ ...player })),
    sessions: sessionCalendar.map((session) => ({ ...session })),
    gpsHistory: gpsHistory.map((row) => ({ ...row })),
    gpsBlocks: gpsBlocks.map((row) => ({ ...row })),
    rpeEntries: rpeEntries.map((row) => ({ ...row })),
    manualTests: manualTests.map((test) => ({ ...test })),
    medicalEvents: medicalEvents.map((event) => ({ ...event })),
    // Left out until the plan is known here, so an old offline copy can never
    // hand back an empty plan as if it were the real one.
    ...(scPlanKnown ? { scPlan: JSON.parse(JSON.stringify(scPlan)) as ScPlan } : {}),
  };
}

export function applyWorkspaceData(data: Partial<WorkspaceData>) {
  if (data.team) Object.assign(team, data.team);
  if (data.players) replace(players, data.players);
  if (data.sessions) replace(sessionCalendar, data.sessions);
  if (data.gpsHistory) replace(gpsHistory, data.gpsHistory);
  if (data.gpsBlocks) replace(gpsBlocks, data.gpsBlocks);
  if (data.rpeEntries) replace(rpeEntries, data.rpeEntries);
  if (data.manualTests) replace(manualTests, data.manualTests);
  if (data.medicalEvents) replace(medicalEvents, data.medicalEvents);
  if (data.scPlan) {
    replaceScPlan(normalizeScPlan(data.scPlan));
    scPlanKnown = true;
  }
  emit();
}

/** Change the season plan in place; saved with the rest of the workspace. */
export function updateScPlan(change: (plan: ScPlan) => void): boolean {
  if (!guardWrite()) return false;
  change(scPlan);
  scPlanKnown = true;
  emit();
  return true;
}

function replace<T>(target: T[], next: T[]) {
  target.splice(0, target.length, ...next);
}

function hydrate(userId: string | null, _migrateLegacy: boolean) {
  if (typeof window === "undefined") return;
  replace(players, []);
  replace(gpsHistory, []);
  replace(gpsBlocks, []);
  replace(rpeEntries, []);
  replace(sessionCalendar, []);
  replace(manualTests, []);
  replace(medicalEvents, []);
  replaceScPlan(emptyScPlan());
  scPlanKnown = false;
  Object.assign(team, {
    id: userId ? `team-${userId}` : "team-unassigned",
    name: "",
    club: "",
    season: "",
    competition: "",
    ageGroup: "Senior",
    gender: "Male",
    headCoach: "",
    fitnessCoach: "",
    configured: false,
    createdAt: undefined,
  });
  if (!userId) {
    version++;
    listeners.forEach((listener) => listener());
    return;
  }
  version++;
  listeners.forEach((listener) => listener());
}

subscribeWorkspaceScope(hydrate);
const initialScope = getWorkspaceScope();
hydrate(initialScope.userId, initialScope.migrateLegacy);

export function useDataVersion() {
  return useSyncExternalStore(
    (cb) => subscribeData(cb),
    () => version,
    () => 0,
  );
}

/* ---------- mutations ---------- */

export function nextPlayerId() {
  let n = players.length + 1;
  while (players.some((p) => p.id === `p${String(n).padStart(2, "0")}`)) n++;
  return `p${String(n).padStart(2, "0")}`;
}

/** Lowest shirt number that is still free in the squad. */
function nextFreeNumber() {
  const taken = new Set(players.map((p) => p.number));
  let n = 1;
  while (taken.has(n)) n += 1;
  return n;
}

/** A squad cannot contain two identical players or two identical shirt numbers. */
function squadConflict(
  candidate: { firstName: string; lastName: string; number: number },
  exceptId?: string,
): string | null {
  const others = players.filter((p) => p.id !== exceptId);
  const sameName = others.find(
    (p) =>
      p.firstName.trim().toLowerCase() === candidate.firstName.trim().toLowerCase() &&
      p.lastName.trim().toLowerCase() === candidate.lastName.trim().toLowerCase(),
  );
  if (sameName) return `${sameName.firstName} ${sameName.lastName} is already in this squad.`;
  if (candidate.number > 0) {
    const sameNumber = others.find((p) => p.number === candidate.number);
    if (sameNumber)
      return `Shirt number ${candidate.number} already belongs to ${sameNumber.firstName} ${sameNumber.lastName}.`;
  }
  return null;
}

export function addPlayer(input: Partial<Player> & Pick<Player, "firstName" | "lastName" | "position">) {
  if (!guardDemo("Adding players to the demo squad")) return false as never;
  if (!guardWrite()) return;
  // A blank / zero number means "give me the next free one" rather than 0.
  const number = input.number && input.number > 0 ? input.number : nextFreeNumber();
  const clash = squadConflict({ firstName: input.firstName, lastName: input.lastName, number });
  if (clash) {
    toast.error("Player not added", { description: clash });
    return;
  }
  const p: Player = {
    id: input.id ?? nextPlayerId(),
    firstName: input.firstName,
    lastName: input.lastName,
    dob: input.dob ?? "",
    position: input.position,
    dominantLeg: input.dominantLeg ?? "Right",
    nationality: input.nationality ?? "",
    number,
    heightCm: input.heightCm ?? 0,
    weightKg: input.weightKg ?? 0,
    bodyFat: input.bodyFat ?? 0,
    availability: input.availability ?? "available",
    note: input.note,
  };
  players.push(p);
  emit();
  return p;
}

export function updatePlayer(id: string, patch: Partial<Player>) {
  if (!guardWrite()) return;
  const i = players.findIndex((p) => p.id === id);
  if (i < 0) return;
  const current = players[i]!;
  const next = { ...current, ...patch };
  // Only validate the identity fields the edit actually touches, so a squad
  // that already contains a legacy duplicate stays editable.
  const nameChanged = next.firstName !== current.firstName || next.lastName !== current.lastName;
  const numberChanged = next.number !== current.number;
  if (nameChanged || numberChanged) {
    const clash = squadConflict(
      {
        firstName: nameChanged ? next.firstName : `__${id}`,
        lastName: nameChanged ? next.lastName : `__${id}`,
        number: numberChanged ? next.number : 0,
      },
      id,
    );
    if (clash) {
      toast.error("Change not saved", { description: clash });
      return;
    }
  }
  players[i] = next;
  emit();
}

/** Transfer out / release: removes the player and all of their records. */
export function removePlayer(id: string) {
  if (!guardDemo("Removing demo players")) return false as never;
  if (!guardWrite()) return;
  replace(players, players.filter((p) => p.id !== id));
  replace(gpsHistory, gpsHistory.filter((g) => g.playerId !== id));
  replace(manualTests, manualTests.filter((t) => t.playerId !== id));
  replace(medicalEvents, medicalEvents.filter((m) => m.playerId !== id));
  delete scPlan.benchmarks[id];
  for (const key of Object.keys(scPlan.rtp)) if (key.startsWith(`${id}|`)) delete scPlan.rtp[key];
  for (const day of Object.values(scPlan.briefing)) delete day[id];
  emit();
}

export function addSession(input: Omit<Session, "id"> & { id?: string }) {
  if (!guardWrite()) return;
  const s: Session = { ...input, id: input.id ?? `s-${input.date}-${Math.random().toString(36).slice(2, 7)}` };
  sessionCalendar.push(s);
  sessionCalendar.sort((a, b) => a.date.localeCompare(b.date));
  emit();
  return s;
}

export function updateSession(id: string, patch: Partial<Session>) {
  if (!guardWrite()) return;
  const i = sessionCalendar.findIndex((s) => s.id === id);
  if (i < 0) return;
  sessionCalendar[i] = { ...sessionCalendar[i]!, ...patch };
  emit();
}

/** Effective status of a session: explicit, else derived from the date. */
export function sessionStatus(s: Session): SessionStatus {
  if (s.status) return s.status;
  const today = new Date().toISOString().slice(0, 10);
  if (s.date > today) return "scheduled";
  return s.actualRpe ? "completed" : "pending";
}

export function setSessionStatus(id: string, status: SessionStatus) {
  if (!guardWrite()) return;
  updateSession(id, { status });
}

export function toggleSessionFavorite(id: string) {
  if (!guardWrite()) return;
  const s = sessionCalendar.find((x) => x.id === id);
  if (s) updateSession(id, { favorite: !s.favorite });
}

/** Duplicate a saved session (e.g. a favourite template) onto another date. */
export function duplicateSession(id: string, date: string) {
  if (!guardWrite()) return;
  const s = sessionCalendar.find((x) => x.id === id);
  if (!s) return;
  const { id: _id, actualRpe: _rpe, ...rest } = s;
  return addSession({ ...rest, date, status: "scheduled", favorite: false });
}


export function removeSession(id: string) {
  if (!guardWrite()) return;
  const s = sessionCalendar.find((x) => x.id === id);
  replace(sessionCalendar, sessionCalendar.filter((x) => x.id !== id));
  if (s) {
    replace(gpsHistory, gpsHistory.filter((g) => g.date !== s.date));
    replace(gpsBlocks, gpsBlocks.filter((g) => g.date !== s.date));
    replace(rpeEntries, rpeEntries.filter((r) => r.date !== s.date));
  }
  emit();
}

/** Add or replace one athlete row for one day. */
export function upsertGps(entry: GpsDay) {
  if (!guardDemo("Editing the demo GPS report")) return false as never;
  if (!guardWrite()) return;
  const i = gpsHistory.findIndex((g) => g.date === entry.date && g.playerId === entry.playerId);
  if (i >= 0) {
    const prev = gpsHistory[i]!;
    gpsHistory[i] = {
      ...prev,
      ...entry,
      extra: { ...(prev.extra ?? {}), ...(entry.extra ?? {}) },
      extraLabels: { ...(prev.extraLabels ?? {}), ...(entry.extraLabels ?? {}) },
    };
  } else gpsHistory.push(entry);
  emit();
}

/** Every club-specific KPI that has actually been imported, with its original label. */
export function customKpis(): Array<{ key: string; label: string }> {
  const found = new Map<string, string>();
  for (const g of gpsHistory) {
    for (const k of Object.keys(g.extra ?? {})) {
      if (!found.has(k)) found.set(k, g.extraLabels?.[k] ?? k);
    }
  }
  return [...found].map(([key, label]) => ({ key, label }));
}

/** Read any metric — core or club-specific — off a GPS day. */
export function gpsValue(g: GpsDay, key: string): number {
  const core = (g as unknown as Record<string, unknown>)[key];
  if (typeof core === "number") return core;
  return g.extra?.[key] ?? 0;
}

/* ---------- per-block GPS ---------- */

/** Store (or replace) the GPS record of one block of one training day. */
export function upsertGpsBlock(entry: GpsBlockRow) {
  if (!guardDemo("Editing the demo GPS report")) return false as never;
  if (!guardWrite()) return;
  const i = gpsBlocks.findIndex((g) => g.date === entry.date && g.playerId === entry.playerId && g.block === entry.block);
  if (i >= 0) gpsBlocks[i] = { ...gpsBlocks[i]!, ...entry };
  else gpsBlocks.push(entry);
  emit();
}

/** Remove every block record of a training day (optionally only one athlete). */
export function removeGpsBlocks(date: string, playerId?: string) {
  if (!guardDemo("Deleting the demo GPS report")) return false as never;
  if (!guardWrite()) return;
  replace(
    gpsBlocks,
    gpsBlocks.filter((g) => !(g.date === date && (!playerId || g.playerId === playerId))),
  );
  emit();
}

/** Every block name that has at least one GPS record. */
export function blocksWithGps(): string[] {
  return [...new Set(gpsBlocks.map((g) => g.block))].sort((a, b) => a.localeCompare(b));
}

/** Read any metric — core or club-specific — off a block record. */
export function gpsBlockValue(g: GpsBlockRow, key: string): number {
  const core = (g as unknown as Record<string, unknown>)[key];
  if (typeof core === "number") return core;
  return g.extra?.[key] ?? 0;
}

export interface BlockOccurrence {
  date: string;
  block: string;
  athletes: number;
  /** Squad average of the selected metric. */
  value: number;
  /** Squad total of the selected metric. */
  total: number;
  minutes: number;
  sessionTitle?: string;
}

/**
 * The same block across every training day it was recorded in — so the coach can
 * compare how much load the squad produced in the same drill on different days.
 */
export function blockOccurrences(block: string, metric: string, playerId?: string): BlockOccurrence[] {
  const rows = gpsBlocks.filter((g) => g.block === block && (!playerId || g.playerId === playerId));
  const byDate = new Map<string, GpsBlockRow[]>();
  for (const r of rows) {
    const list = byDate.get(r.date) ?? [];
    list.push(r);
    byDate.set(r.date, list);
  }
  return [...byDate.entries()]
    .map(([date, list]) => {
      const total = list.reduce((a, r) => a + gpsBlockValue(r, metric), 0);
      const session = sessionCalendar.find((s) => s.date === date);
      return {
        date,
        block,
        athletes: list.length,
        total: +total.toFixed(1),
        value: +(total / (list.length || 1)).toFixed(1),
        minutes: Math.round(list.reduce((a, r) => a + (r.minutes || 0), 0) / (list.length || 1)),
        ...(session ? { sessionTitle: session.title } : {}),
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Block records of one training day. */
export const blockRowsFor = (date: string) => gpsBlocks.filter((g) => g.date === date);

/* ---------- manual RPE load (sessions/blocks without GPS) ---------- */

/** Save (or replace) one manual RPE record for a player + day + block. */
export function upsertRpeEntry(entry: Omit<RpeEntry, "id"> & { id?: string }) {
  if (!guardWrite()) return;
  const i = rpeEntries.findIndex(
    (r) => r.date === entry.date && r.playerId === entry.playerId && r.block === entry.block,
  );
  if (i >= 0) rpeEntries[i] = { ...rpeEntries[i]!, ...entry, id: rpeEntries[i]!.id };
  else rpeEntries.push({ ...entry, id: entry.id ?? `rpe-${Math.random().toString(36).slice(2, 9)}` });
  emit();
}

/** Apply the same RPE + minutes to a list of athletes in one go. */
export function bulkRpeEntries(
  date: string,
  block: string,
  playerIds: string[],
  rpe: number,
  minutes: number,
  note?: string,
) {
  if (!guardWrite()) return;
  for (const playerId of playerIds) {
    const i = rpeEntries.findIndex((r) => r.date === date && r.playerId === playerId && r.block === block);
    const row: RpeEntry = {
      id: i >= 0 ? rpeEntries[i]!.id : `rpe-${Math.random().toString(36).slice(2, 9)}`,
      date,
      playerId,
      block,
      rpe,
      minutes,
      ...(note ? { note } : {}),
    };
    if (i >= 0) rpeEntries[i] = row;
    else rpeEntries.push(row);
  }
  emit();
}

export function removeRpeEntry(id: string) {
  if (!guardWrite()) return;
  replace(rpeEntries, rpeEntries.filter((r) => r.id !== id));
  emit();
}

export function removeRpeEntries(date: string, block?: string) {
  if (!guardWrite()) return;
  replace(rpeEntries, rpeEntries.filter((r) => !(r.date === date && (block === undefined || r.block === block))));
  emit();
}

export const rpeEntriesFor = (date: string, playerId?: string) =>
  rpeEntries.filter((r) => r.date === date && (!playerId || r.playerId === playerId));

/** A manual block record is ignored when the same block already has GPS (no double counting). */
export function rpeEntryCounts(r: RpeEntry) {
  if (!r.block) return true;
  return !gpsBlocks.some((g) => g.date === r.date && g.playerId === r.playerId && g.block === r.block);
}

/** Manual sRPE load (AU) of one athlete on one day. */
export function manualLoadFor(playerId: string, date: string) {
  return rpeEntries
    .filter((r) => r.playerId === playerId && r.date === date && rpeEntryCounts(r))
    .reduce((a, r) => a + (r.rpe || 0) * (r.minutes || 0), 0);
}

/** GPS training load (AU) of one athlete on one day — driven by the configured load model. */
export function gpsLoadFor(playerId: string, date: string) {
  return gpsHistory
    .filter((g) => g.playerId === playerId && g.date === date)
    .reduce((a, g) => a + gpsRowLoad(g), 0);
}

export interface DayLoad {
  date: string;
  gps: number;
  manual: number;
  total: number;
}

/** GPS load + manual RPE load for a day — the real total the athlete absorbed. */
export function dayLoad(playerId: string, date: string): DayLoad {
  const gps = Math.round(gpsLoadFor(playerId, date));
  const manual = Math.round(manualLoadFor(playerId, date));
  return { date, gps, manual, total: gps + manual };
}

/** Every day (GPS or manual) that has load for this athlete, oldest first. */
export function loadDays(playerId: string): DayLoad[] {
  const dates = new Set<string>();
  for (const g of gpsHistory) if (g.playerId === playerId) dates.add(g.date);
  for (const r of rpeEntries) if (r.playerId === playerId && rpeEntryCounts(r)) dates.add(r.date);
  return [...dates].sort().map((d) => dayLoad(playerId, d));
}

/** Squad-wide manual load of a day, for reports. */
export function manualLoadSummary(date: string) {
  const rows = rpeEntries.filter((r) => r.date === date && rpeEntryCounts(r));
  const blocks = [...new Set(rows.map((r) => r.block || "Whole session"))];
  const athletes = new Set(rows.map((r) => r.playerId)).size;
  const load = rows.reduce((a, r) => a + r.rpe * r.minutes, 0);
  const rpe = rows.length ? +(rows.reduce((a, r) => a + r.rpe, 0) / rows.length).toFixed(1) : 0;
  return { blocks, athletes, load: Math.round(load), rpe, rows };
}

export function removeGps(date: string, playerId: string) {
  if (!guardDemo("Deleting the demo GPS report")) return false as never;
  if (!guardWrite()) return;
  replace(gpsHistory, gpsHistory.filter((g) => !(g.date === date && g.playerId === playerId)));
  emit();
}

export function setRpe(date: string, playerId: string, rpe: number) {
  if (!guardWrite()) return;
  const g = gpsHistory.find((x) => x.date === date && x.playerId === playerId);
  if (!g) return;
  g.rpe = rpe;
  emit();
}

export function addManualTest(t: Omit<ManualTest, "id">) {
  if (!guardWrite()) return;
  const existing = manualTests.findIndex(
    (x) => x.playerId === t.playerId && x.round === t.round && x.test === t.test,
  );
  if (existing >= 0) manualTests[existing] = { ...manualTests[existing]!, ...t };
  else manualTests.push({ ...t, id: `mt-${Math.random().toString(36).slice(2, 9)}` });
  emit();
}

export function addMedicalEvent(e: MedicalEvent) {
  if (!guardWrite()) return;
  medicalEvents.push(e);
  emit();
}

export function removeMedicalEvent(playerId: string, from: string) {
  if (!guardWrite()) return;
  replace(medicalEvents, medicalEvents.filter((m) => !(m.playerId === playerId && m.from === from)));
  delete scPlan.rtp[`${playerId}|${from}`];
  emit();
}

/** Edit one injury / illness record (identified by player + start date). */
export function updateMedicalEvent(playerId: string, from: string, patch: Partial<MedicalEvent>) {
  if (!guardWrite()) return false;
  const i = medicalEvents.findIndex((m) => m.playerId === playerId && m.from === from);
  if (i < 0) return false;
  medicalEvents[i] = { ...medicalEvents[i]!, ...patch };
  emit();
  return true;
}

/** Wipe every local change and go back to the imported workbook. */
export function resetToWorkbook() {
  if (!guardDemo("Resetting the workspace")) return false as never;
  if (!guardWrite()) return;
  replace(players, seedPlayers());
  replace(gpsHistory, seedGps());
  replace(gpsBlocks, []);
  replace(rpeEntries, []);
  replace(sessionCalendar, seedSessions());
  replace(manualTests, []);
  replace(medicalEvents, []);
  emit();
}

/* ---------- team lifecycle ---------- */

/** True once the coach has completed team setup for this workspace. */
export function isTeamConfigured() {
  return Boolean(team.configured && team.club.trim() && team.name.trim());
}

/** Create or update the single team of this workspace. */
export function saveTeam(patch: Partial<Team>) {
  if (!guardDemo("Changing the demo team")) return false as never;
  if (!guardWrite()) return false;
  Object.assign(team, patch, {
    configured: true,
    createdAt: team.createdAt ?? new Date().toISOString(),
  });
  emit();
  return true;
}

/** Delete every record (players, GPS, sessions, tests, medical) but keep the team. */
export function clearWorkspaceRecords() {
  if (!guardDemo("Deleting demo records")) return false as never;
  if (!guardWrite()) return false;
  replace(players, []);
  replace(gpsHistory, []);
  replace(gpsBlocks, []);
  replace(rpeEntries, []);
  replace(sessionCalendar, []);
  replace(manualTests, []);
  replace(medicalEvents, []);
  replaceScPlan(emptyScPlan());
  scPlanKnown = true;
  emit();
  return true;
}

/** Delete the team and everything attached to it, so a new team can be created. */
export function deleteTeamAndData() {
  if (!guardDemo("Deleting the demo team")) return false as never;
  if (!guardWrite()) return false;
  clearWorkspaceRecords();
  Object.assign(team, {
    name: "",
    club: "",
    season: "",
    competition: "",
    ageGroup: "Senior",
    gender: "Male",
    headCoach: "",
    fitnessCoach: "",
    configured: false,
    createdAt: undefined,
  });
  emit();
  return true;
}



export const fullName = (p: Player) => `${p.firstName} ${p.lastName}`;
export const initials = (p: Player) => `${p.firstName[0] ?? "?"}${p.lastName[0] ?? ""}`;

export const age = (dob: string) => {
  if (!dob) return 0;
  const d = new Date(dob);
  const now = new Date(today);
  let a = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) a--;
  return a;
};

export const bmi = (p: Player) =>
  p.heightCm > 0 ? +(p.weightKg / Math.pow(p.heightCm / 100, 2)).toFixed(1) : 0;

export const getPlayer = (id: string) => players.find((p) => p.id === id);

/* ---------- deterministic pseudo random (wellness only) ---------- */
function seeded(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

const positionProfile: Record<Position, { dist: number; hsr: number; sprint: number; speed: number }> = {
  GK: { dist: 3600, hsr: 90, sprint: 15, speed: 24.5 },
  CB: { dist: 5400, hsr: 380, sprint: 70, speed: 30.2 },
  FB: { dist: 6200, hsr: 720, sprint: 165, speed: 32.6 },
  CM: { dist: 6800, hsr: 610, sprint: 105, speed: 30.8 },
  AM: { dist: 6300, hsr: 660, sprint: 140, speed: 31.5 },
  W: { dist: 6100, hsr: 830, sprint: 215, speed: 33.4 },
  ST: { dist: 5800, hsr: 690, sprint: 180, speed: 32.9 },
};

export function dateNAgo(n: number, asOf: string = today) {
  const d = new Date(asOf);
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

export const drills: Drill[] = [
  { id: "d1", name: "ACTIVATION & WARM UP", categories: ["Mobility", "Coordination"], intensity: "Low", rpe: 3, duration: "12 min", area: "20 × 20 m", players: 22 },
  { id: "d2", name: "RONDO > AT", categories: ["Rondo", "Possession"], intensity: "Moderate", rpe: 6, duration: "3 × 4 min", area: "12 × 12 m", players: 8 },
  { id: "d3", name: "POSSESION > AT", categories: ["Possession", "Aerobic"], intensity: "Moderate", rpe: 7, duration: "4 × 5 min", area: "50 × 40 m", players: 19 },
  { id: "d4", name: "SMALL SIDED GAME", categories: ["Aerobic", "Anaerobic"], intensity: "High", rpe: 8, duration: "4 × 4 min", area: "30 × 25 m", players: 12 },
  { id: "d5", name: "SPEED & AGILITY", categories: ["Speed", "Acceleration"], intensity: "High", rpe: 7, duration: "5 reps", area: "40 m lane", players: 22 },
  { id: "d6", name: "FINISHING", categories: ["Finishing", "Technical"], intensity: "Moderate", rpe: 6, duration: "18 min", area: "Half pitch", players: 18 },
  { id: "d7", name: "MOBILITY & STABILITY", categories: ["Strength", "Core"], intensity: "Moderate", rpe: 4, duration: "10 min", area: "Gym", players: 22 },
  { id: "d8", name: "MATCH GAME", categories: ["Tactical"], intensity: "High", rpe: 9, duration: "90 min", area: "Full pitch", players: 22 },
];

export const getDrill = (id: string) => drills.find((d) => d.id === id) ?? drills[0]!;

export const playerDays = (id: string) => gpsHistory.filter((g) => g.playerId === id);

export const lastNDays = (id: string, n: number) => {
  const cutoff = dateNAgo(n - 1);
  return playerDays(id).filter((g) => g.date >= cutoff && g.date <= today);
};

const sum = (arr: number[]) => arr.reduce((a, b) => a + b, 0);
export const avg = (arr: number[]) => (arr.length ? sum(arr) / arr.length : 0);

export interface LoadSummary {
  acute: number;
  chronic: number;
  acwr: number;
  monotony: number;
  strain: number;
  chronicReliable: boolean;
}

export function loadSummary(id: string, acuteWindow = 7, chronicWindow = 28, asOf: string = today): LoadSummary {
  const days = loadDays(id);
  const sRpe = days.map((d) => ({ date: d.date, load: d.total }));
  const acuteDays = sRpe.filter((d) => d.date >= dateNAgo(acuteWindow - 1, asOf));
  const chronicDays = sRpe.filter((d) => d.date >= dateNAgo(chronicWindow - 1, asOf));
  const acute = sum(acuteDays.map((d) => d.load));
  const chronicTotal = sum(chronicDays.map((d) => d.load));
  const chronic = chronicTotal / (chronicWindow / acuteWindow);
  // Foster's monotony needs every calendar day of the week, rest days included
  // as a zero. Averaging only the days that happen to have a record inflates
  // the mean, hides the variation and under-reports monotony/strain.
  const byDate = new Map(acuteDays.map((d) => [d.date, d.load]));
  const loads = Array.from({ length: acuteWindow }, (_, i) => byDate.get(dateNAgo(i, asOf)) ?? 0);
  const mean = avg(loads);
  const sd = Math.sqrt(avg(loads.map((l) => (l - mean) ** 2)));
  const monotony = sd > 0 ? mean / sd : 0;
  return {
    acute: Math.round(acute),
    chronic: Math.round(chronic),
    acwr: chronic ? +(acute / chronic).toFixed(2) : 0,
    monotony: +monotony.toFixed(2),
    strain: Math.round(acute * monotony),
    chronicReliable: days.filter((d) => d.date >= dateNAgo(chronicWindow - 1, asOf)).length >= 12,
  };
}

/** Rolling day-by-day ACWR for the last `days` calendar days. */
export function acwrSeries(id: string, days = 42, acuteWindow = 7, chronicWindow = 28, asOf: string = today) {
  const daily = loadDays(id);
  const byDate = new Map(daily.map((d) => [d.date, d.total]));
  const out: Array<{ date: string; acwr: number; acute: number; chronic: number; load: number }> = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = dateNAgo(i, asOf);
    const from = (n: number) => {
      const d = new Date(date);
      d.setDate(d.getDate() - (n - 1));
      return d.toISOString().slice(0, 10);
    };
    const window = (n: number) =>
      [...byDate.entries()].filter(([k]) => k >= from(n) && k <= date).reduce((a, [, v]) => a + v, 0);
    const acute = window(acuteWindow);
    const chronic = window(chronicWindow) / (chronicWindow / acuteWindow);
    out.push({
      date,
      load: Math.round(byDate.get(date) ?? 0),
      acute: Math.round(acute),
      chronic: Math.round(chronic),
      acwr: chronic ? +(acute / chronic).toFixed(2) : 0,
    });
  }
  return out;
}

export interface PlayerMetrics {
  player: Player;
  distance7: number;
  hsr7: number;
  sprint7: number;
  maxSpeed: number;
  rpe7: number;
  load: LoadSummary;
}

export function playerMetrics(p: Player): PlayerMetrics {
  const d7 = lastNDays(p.id, 7);
  return {
    player: p,
    distance7: Math.round(sum(d7.map((d) => d.distance))),
    hsr7: Math.round(sum(d7.map((d) => d.hsr))),
    sprint7: Math.round(sum(d7.map((d) => d.sprint))),
    maxSpeed: +Math.max(...d7.map((d) => d.maxSpeed), 0).toFixed(1),
    rpe7: +avg(d7.filter((d) => d.rpe > 0).map((d) => d.rpe)).toFixed(1),
    load: loadSummary(p.id),
  };
}

export const squadMetrics = () => players.map(playerMetrics);

export function squadStats(metric: (m: PlayerMetrics) => number) {
  const vals = squadMetrics().map(metric).filter((v) => v > 0);
  const sorted = [...vals].sort((a, b) => a - b);
  const mean = avg(vals);
  return {
    mean: Math.round(mean),
    median: Math.round(sorted[Math.floor(sorted.length / 2)] ?? 0),
    min: Math.round(sorted[0] ?? 0),
    max: Math.round(sorted[sorted.length - 1] ?? 0),
    sd: Math.round(Math.sqrt(avg(vals.map((v) => (v - mean) ** 2)))),
  };
}

export function positionAverage(pos: Position, metric: (m: PlayerMetrics) => number) {
  const vals = squadMetrics()
    .filter((m) => m.player.position === pos)
    .map(metric)
    .filter((v) => v > 0);
  return Math.round(avg(vals));
}

/* ---------- wellness (staff entry — seeded until entered) ---------- */
export interface Wellness {
  playerId: string;
  sleep: number;
  fatigue: number;
  soreness: number;
  stress: number;
  mood: number;
}

export const wellnessToday: Wellness[] = [];

/** Replaces today's wellness snapshot (fed by the wellness store). */
export function setWellnessToday(list: Wellness[]) {
  wellnessToday.splice(0, wellnessToday.length, ...list);
  version++;
  listeners.forEach((l) => l());
}

export const wellnessScore = (w: Wellness) =>
  +(((w.sleep + w.fatigue + w.soreness + w.stress + w.mood) / 25) * 100).toFixed(0);

export const playerWellness = (id: string): Wellness =>
  wellnessToday.find((w) => w.playerId === id) ?? { playerId: id, sleep: 3, fatigue: 3, soreness: 3, stress: 3, mood: 3 };

/* ---------- testing (real 30/07/2025 battery) ---------- */
const normName = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

export function testPlayerId(first: string, last: string): string | null {
  const l = normName(last);
  const f = normName(first);
  const hit = players.find((p) => normName(p.lastName) === l || normName(p.firstName + p.lastName).includes(l + f));
  return hit?.id ?? players.find((p) => normName(p.lastName).startsWith(l.slice(0, 5)))?.id ?? null;
}

export function testingHistory(_id: string): TestResult[] {
  return [];
}

export const playerMedical = (id: string) => medicalEvents.filter((m) => m.playerId === id);

export const RTP_STAGES = [
  "Injury",
  "Rehabilitation",
  "Individual Training",
  "Partial Team Training",
  "Full Training",
  "Match Available",
];

/* ---------- availability ---------- */
export function availabilitySummary(id: string) {
  const days = playerDays(id);
  const total = days.length;
  const counts = { full: 0, partial: 0, individual: 0, missed: 0 };
  days.forEach((d) => {
    if (d.status === "Full Training") counts.full++;
    else if (d.status === "Partial Training" || d.status === "Modified Training") counts.partial++;
    else if (d.status === "Individual Training" || d.status === "Rehabilitation") counts.individual++;
    else counts.missed++;
  });
  const pct = total ? ((counts.full + counts.partial * 0.5) / total) * 100 : 0;
  return { total, ...counts, availability: +pct.toFixed(1) };
}

export function squadAvailability() {
  const c: Record<Availability, number> = { available: 0, partial: 0, individual: 0, rehab: 0, injured: 0, ill: 0 };
  players.forEach((p) => c[p.availability]++);
  return c;
}

/* ---------- attention list ---------- */
export interface Alert {
  playerId: string;
  severity: "high" | "medium" | "info";
  kind: "Observation" | "Recommendation";
  text: string;
}

export function alerts(): Alert[] {
  const out: Alert[] = [];
  const hsrMean = squadStats((m) => m.hsr7).mean || 1;
  squadMetrics().forEach((m) => {
    const p = m.player;
    if (m.load.acwr > 1.35 && m.load.acute > 0)
      out.push({ playerId: p.id, severity: "high", kind: "Observation", text: `Seven-day workload is substantially higher than the recent baseline (ACWR ${m.load.acwr}).` });
    if (m.hsr7 > hsrMean * 1.3)
      out.push({ playerId: p.id, severity: "medium", kind: "Observation", text: `HSR over 7 days is ${Math.round(((m.hsr7 - hsrMean) / hsrMean) * 100)}% above squad average.` });
    if (m.sprint7 < 90 && p.position !== "GK" && p.availability === "available")
      out.push({ playerId: p.id, severity: "medium", kind: "Recommendation", text: `Low sprint exposure in the last 7 days (${m.sprint7} m). Consider scheduled max-velocity exposure.` });
    const w = playerWellness(p.id);
    if (wellnessScore(w) < 55)
      out.push({ playerId: p.id, severity: "medium", kind: "Observation", text: `Wellness score ${wellnessScore(w)}% — elevated fatigue and soreness reported today.` });
    if (p.availability === "injured" || p.availability === "rehab")
      out.push({ playerId: p.id, severity: "info", kind: "Observation", text: `Currently in the return-to-play pathway (${p.note ?? "rehabilitation"}).` });
  });
  return out;
}

/* ---------- squad trend series ---------- */
export function squadTrend(days = 28) {
  const dates = Array.from(new Set(gpsHistory.map((g) => g.date)))
    .sort()
    .filter((d) => d >= dateNAgo(days - 1) && d <= today);
  const extras = customKpis();
  return dates.map((date) => {
    const rows = gpsHistory.filter((g) => g.date === date && g.minutes > 0);
    const custom: Record<string, number> = {};
    for (const k of extras) {
      const vals = rows.map((r) => r.extra?.[k.key]).filter((v): v is number => typeof v === "number");
      custom[k.key] = vals.length ? +avg(vals).toFixed(1) : 0;
    }
    const base = {
      date: date.slice(5),
      distance: Math.round(avg(rows.map((r) => r.distance))),
      hsr: Math.round(avg(rows.map((r) => r.hsr))),
      sprint: Math.round(avg(rows.map((r) => r.sprint))),
      maxSpeed: +avg(rows.map((r) => r.maxSpeed)).toFixed(1),
      accel: Math.round(avg(rows.map((r) => r.accel))),
      decel: Math.round(avg(rows.map((r) => r.decel))),
      minutes: Math.round(avg(rows.map((r) => r.minutes))),
      rpe: +avg(rows.map((r) => r.rpe)).toFixed(1),
      load: Math.round(avg(rows.map((r) => gpsRowLoad(r)))),
    };
    // club-specific KPIs ride along without widening the typed core shape
    return Object.assign(base, custom);
  });
}

export function playerTrend(id: string, days = 28) {
  return playerDays(id)
    .filter((d) => d.date >= dateNAgo(days - 1))
    .map((d) => ({
      date: d.date.slice(5),
      distance: d.distance,
      hsr: d.hsr,
      sprint: d.sprint,
      maxSpeed: d.maxSpeed,
      accel: d.accel,
      decel: d.decel,
      minutes: d.minutes,
      rpe: d.rpe,
      load: gpsRowLoad(d),
      ...(d.extra ?? {}),
    }));
}


/* ---------- GPS import matching ---------- */
export interface ImportRow {
  raw: string;
  matchedId: string | null;
  confidence: number;
  distance: number;
  hsr: number;
  sprint: number;
  maxSpeed: number;
}

const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z\s,]/g, "")
    .trim();

export function matchName(rawName: string): { id: string | null; confidence: number } {
  let name = normalize(rawName);
  if (name.includes(",")) {
    const [last, first] = name.split(",").map((s) => s.trim());
    name = `${first} ${last}`;
  }
  const parts = name.split(/\s+/).filter(Boolean);
  let best: { id: string | null; confidence: number } = { id: null, confidence: 0 };
  players.forEach((p) => {
    const first = p.firstName.toLowerCase();
    const last = p.lastName.toLowerCase();
    let score = 0;
    const hasLast = parts.some((t) => last.split(/\s+/).includes(t));
    const hasFirst = parts.some((t) => first.split(/\s+/).includes(t));
    const initialFirst = parts.some((t) => t.length <= 2 && t[0] === first[0]);
    if (hasLast && hasFirst) score = 1;
    else if (hasLast && initialFirst) score = 0.82;
    else if (hasLast) score = 0.6;
    if (score > best.confidence) best = { id: p.id, confidence: score };
  });
  return best.confidence >= 0.6 ? best : { id: null, confidence: best.confidence };
}

export const sampleImportNames: string[] = [];

export function buildImportRows(): ImportRow[] {
  return sampleImportNames.map((raw, i) => {
    const m = matchName(raw);
    const rnd = seeded(77 + i * 13);
    const prof = m.id ? positionProfile[getPlayer(m.id)!.position] : positionProfile.CM;
    return {
      raw,
      matchedId: m.id,
      confidence: m.confidence,
      distance: Math.round(prof.dist * (0.9 + rnd() * 0.25)),
      hsr: Math.round(prof.hsr * (0.8 + rnd() * 0.5)),
      sprint: Math.round(prof.sprint * (0.7 + rnd() * 0.6)),
      maxSpeed: +(prof.speed * (0.9 + rnd() * 0.1)).toFixed(1),
    };
  });
}

export const PROVIDER_MAP: Array<{ provider: string; raw: string; internal: string }> = [
  { provider: "Catapult", raw: "Total Distance (m)", internal: "DISTANCE" },
  { provider: "STATSports", raw: "HSR Distance", internal: "HSR" },
  { provider: "GPEXE", raw: "High Velocity Running", internal: "HSR" },
  { provider: "Catapult", raw: "Velocity Band 6 Distance", internal: "SPRINT" },
  { provider: "STATSports", raw: "Max Speed (km/h)", internal: "MAX_SPEED" },
  { provider: "GPEXE", raw: "Acc Events > 3 m/s²", internal: "ACCEL" },
  { provider: "Catapult", raw: "Player Load", internal: "PLAYER_LOAD" },
];

export const acwrStatus = (acwr: number) =>
  acwr === 0 ? "no-data" : acwr > 1.5 ? "high" : acwr > 1.3 ? "caution" : acwr < 0.8 ? "low" : "optimal";

/* ------------------------------------------------------------------ */
/* Block-level GPS association                                         */
/* ------------------------------------------------------------------ */

export interface BlockLoadRow {
  block: string;
  minutes: number;
  rpe: number;
  distance: number;
  hsr: number;
  sprint: number;
  accel: number;
  decel: number;
  jumps: number;
  load: number;
  share: number;
}

/** Blocks of a session (explicit names, else derived from the plan). */
export function sessionBlocks(s: Session): string[] {
  const fromPlan = [...new Set((s.plan ?? []).map((i) => i.block ?? "BLOCK 1"))];
  if (s.blockNames?.length) {
    const extra = fromPlan.filter((b) => !s.blockNames!.includes(b));
    return [...s.blockNames, ...extra];
  }
  return fromPlan;
}

/**
 * Split the day's recorded GPS totals across the planned blocks.
 *
 * If the session is not cut into blocks the whole day is returned as one row —
 * exactly the behaviour asked for: "if it's not, associate the whole training".
 * Volume metrics follow duration; intensity metrics (HSR, sprint, power) are
 * weighted by duration × intensity so a 12-minute SSG gets more sprint than a
 * 12-minute warm-up.
 */
export function blockDistribution(session: Session, playerId?: string): BlockLoadRow[] {
  const rows = gpsHistory.filter((g) => g.date === session.date && (!playerId || g.playerId === playerId));
  const tot = {
    minutes: playerId ? (rows[0]?.minutes ?? 0) : avg(rows.map((r) => r.minutes)),
    distance: playerId ? (rows[0]?.distance ?? 0) : avg(rows.map((r) => r.distance)),
    hsr: playerId ? (rows[0]?.hsr ?? 0) : avg(rows.map((r) => r.hsr)),
    sprint: playerId ? (rows[0]?.sprint ?? 0) : avg(rows.map((r) => r.sprint)),
    accel: playerId ? (rows[0]?.accel ?? 0) : avg(rows.map((r) => r.accel)),
    decel: playerId ? (rows[0]?.decel ?? 0) : avg(rows.map((r) => r.decel)),
    jumps: playerId ? (rows[0]?.jumps ?? 0) : avg(rows.map((r) => r.jumps ?? 0)),
    rpe: playerId ? (rows[0]?.rpe ?? 0) : avg(rows.map((r) => r.rpe)),
  };

  const plan = (session.plan ?? []).filter((i) => (i.durationMin || 0) > 0);
  const blocks = sessionBlocks(session).filter((b) => plan.some((i) => (i.block ?? "BLOCK 1") === b));

  if (!plan.length || blocks.length < 2) {
    return [
      {
        block: "WHOLE SESSION",
        minutes: Math.round(tot.minutes),
        rpe: +tot.rpe.toFixed(1),
        distance: Math.round(tot.distance),
        hsr: Math.round(tot.hsr),
        sprint: Math.round(tot.sprint),
        accel: Math.round(tot.accel),
        decel: Math.round(tot.decel),
        jumps: Math.round(tot.jumps),
        load: Math.round(tot.rpe * tot.minutes),
        share: 1,
      },
    ];
  }

  const per = blocks.map((b) => {
    const items = plan.filter((i) => (i.block ?? "BLOCK 1") === b);
    const minutes = items.reduce((a, i) => a + i.durationMin, 0);
    const weighted = items.reduce((a, i) => a + i.durationMin * (i.rpe || 5), 0);
    const rpe = minutes ? weighted / minutes : 0;
    return { block: b, minutes, rpe, vol: minutes, int: minutes * Math.pow(rpe / 5, 2) };
  });

  const volSum = per.reduce((a, b) => a + b.vol, 0) || 1;
  const intSum = per.reduce((a, b) => a + b.int, 0) || 1;
  const planMinutes = per.reduce((a, b) => a + b.minutes, 0) || 1;

  return per.map((p) => {
    const v = p.vol / volSum;
    const i = p.int / intSum;
    return {
      block: p.block,
      minutes: Math.round(tot.minutes * (p.minutes / planMinutes)),
      rpe: +p.rpe.toFixed(1),
      distance: Math.round(tot.distance * v),
      hsr: Math.round(tot.hsr * i),
      sprint: Math.round(tot.sprint * i),
      accel: Math.round(tot.accel * i),
      decel: Math.round(tot.decel * i),
      jumps: Math.round(tot.jumps * i),
      load: Math.round(tot.rpe * tot.minutes * v),
      share: +v.toFixed(3),
    };
  });
}

/** True when GPS rows exist for the session date. */
export const sessionHasGps = (s: Session) => gpsHistory.some((g) => g.date === s.date);
