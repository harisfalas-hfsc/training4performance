import { supabase } from "@/integrations/supabase/client";
import {
  applyWorkspaceData,
  isScPlanKnown,
  subscribeData,
  workspaceSnapshot,
  type GpsDay,
  type GpsBlockRow,
  type RpeEntry,
  type ManualTest,
  type MedicalEvent,
  type Player,
  type Session,
  type Team,
} from "@/data/performance";
import { applyTestRecords, subscribeTests, testRecordsSnapshot, type TestRecord } from "@/data/testing";
import type { Json } from "@/integrations/supabase/types";
import { emptyScPlan, normalizeScPlan } from "@/lib/periodization";
import { canWrite } from "@/lib/access";
import { getWorkspaceScope } from "@/lib/workspace-scope";
import { isDemoActive } from "@/lib/demo";
import {
  clearOfflineWorkspace,
  hasOfflinePending,
  isOnline,
  readOfflineWorkspace,
  writeOfflineWorkspace,
} from "@/lib/offline-cache";

let activeWorkspaceUser: string | null = null;
/** Cloud hydration must happen once per signed-in user, never on every page change. */
let hydratedUser: string | null = null;

export async function hydrateWorkspace(userId: string): Promise<boolean> {
  // The public demo runs in its own sandbox scope and never touches the cloud.
  if (isDemoActive()) return false;
  // Extra teams (administrator only) live locally in their own scope.
  if (getWorkspaceScope().userId !== userId) return false;
  if (hydratedUser === userId) return true;
  hydratedUser = userId;
  activeWorkspaceUser = userId;
  const cached = readOfflineWorkspace(userId);
  // No connection, or local edits still waiting to be pushed: the browser copy
  // is authoritative until the cloud has accepted them.
  if (cached && (!isOnline() || cached.pending)) {
    applyWorkspaceData(cached.workspace);
    applyTestRecords(cached.tests ?? []);
    if (!isOnline()) return true;
  } else if (!isOnline()) {
    return true;
  }
  const { data, error } = await supabase
    .from("workspace_data")
    .select("team,players,sessions,gps_history,gps_blocks,rpe_entries,manual_tests,medical_events,test_records,sc_plan")
    .eq("user_id", userId)
    .maybeSingle();
  if (error || activeWorkspaceUser !== userId) {
    if (error) {
      hydratedUser = null;
      // Offline / unreachable cloud: fall back to the local copy instead of
      // showing an empty platform.
      if (cached) {
        applyWorkspaceData(cached.workspace);
        applyTestRecords(cached.tests ?? []);
        hydratedUser = userId;
        return true;
      }
    }
    return false;
  }
  if (!data) {
    // The cloud is authoritative. An empty workspace must stay empty; never
    // resurrect retired browser data after an account or workspace purge.
    applyWorkspaceData({
      team: { id: `team-${userId}`, name: "", club: "", season: "", competition: "", ageGroup: "Senior", gender: "Male", headCoach: "", fitnessCoach: "", configured: false },
      players: [],
      sessions: [],
      gpsHistory: [],
      gpsBlocks: [],
      rpeEntries: [],
      manualTests: [],
      medicalEvents: [],
      scPlan: emptyScPlan(),
    });
    applyTestRecords([]);
    writeOfflineWorkspace(userId, workspaceSnapshot(), [], false);
    return true;
  }
  const cloudPlayers = (data.players ?? []) as unknown as Player[];
  applyWorkspaceData({
    team: data.team as unknown as Team,
    players: cloudPlayers,
    sessions: data.sessions as unknown as Session[],
    gpsHistory: data.gps_history as unknown as GpsDay[],
    gpsBlocks: (data.gps_blocks ?? []) as unknown as GpsBlockRow[],
    rpeEntries: (data.rpe_entries ?? []) as unknown as RpeEntry[],
    manualTests: data.manual_tests as unknown as ManualTest[],
    medicalEvents: data.medical_events as unknown as MedicalEvent[],
    scPlan: normalizeScPlan(data.sc_plan),
  });
  const cloudTests = (data.test_records ?? []) as unknown as TestRecord[];
  // An empty cloud array is authoritative too. Always replace browser state so
  // deleted fitness tests can never survive in an old local cache.
  applyTestRecords(Array.isArray(cloudTests) ? cloudTests : []);
  writeOfflineWorkspace(userId, workspaceSnapshot(), testRecordsSnapshot(), false);
  return true;
}

/** Called on sign-out / account switch so the next user hydrates cleanly. */
export function resetWorkspaceHydration() {
  hydratedUser = null;
  activeWorkspaceUser = null;
}


export async function syncWorkspace(userId: string) {
  if (isDemoActive()) return;
  const scope = getWorkspaceScope();
  if (!canWrite() || scope.userId !== userId) return;
  const data = workspaceSnapshot();
  const tests = testRecordsSnapshot();
  // Always keep the local copy current, so a reload with no connection still
  // shows everything the coach has entered.
  writeOfflineWorkspace(userId, data, tests, true);
  if (!isOnline()) return;
  const toJson = (value: unknown) => JSON.parse(JSON.stringify(value)) as NonNullable<Json>;
  const { error: pushError } = await supabase.from("workspace_data").upsert(
    {
      user_id: userId,
      team: toJson(data.team),
      players: toJson(data.players),
      sessions: toJson(data.sessions),
      gps_history: toJson(data.gpsHistory),
      gps_blocks: toJson(data.gpsBlocks),
      rpe_entries: toJson(data.rpeEntries),
      manual_tests: toJson(data.manualTests),
      medical_events: toJson(data.medicalEvents),
      test_records: toJson(tests),
      // Only once the plan is known here — never overwrite it from a stale copy.
      ...(isScPlanKnown() && data.scPlan ? { sc_plan: toJson(data.scPlan) } : {}),
    },
    { onConflict: "user_id" },
  );
  // Cleanly synced — nothing is waiting for the connection any more.
  if (!pushError) writeOfflineWorkspace(userId, data, tests, false);
}

/**
 * Pushes a lightweight usage snapshot (counts only, no reports) so the
 * administrator can see what each coach has created.
 */
export async function syncUsageSnapshot(input: {
  userId: string;
  clubName: string | null;
  teamName: string | null;
  players: number;
  sessions: number;
  gpsRows: number;
  tests: number;
  playerNames: string[];
}) {
  try {
    await Promise.all([
      supabase.from("usage_snapshots").upsert(
        {
          user_id: input.userId,
          club_name: input.clubName,
          team_name: input.teamName,
          players: input.players,
          sessions: input.sessions,
          gps_rows: input.gpsRows,
          tests: input.tests,
          player_names: input.playerNames,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      ),
      syncWorkspace(input.userId),
    ]);
  } catch {
    /* usage reporting is best-effort */
  }
}

/** Removes the coach's synced workspace + usage snapshot from the cloud. */
export async function clearRemoteWorkspace(userId: string): Promise<boolean> {
  clearOfflineWorkspace(userId);
  // Stop pending writes before deleting. Otherwise an already-scheduled save can
  // recreate the workspace immediately after the delete finishes.
  stopWorkspaceAutoSync();
  activeWorkspaceUser = null;
  hydratedUser = null;
  const [workspaceResult, usageResult] = await Promise.all([
    supabase.from("workspace_data").delete().eq("user_id", userId),
    supabase
      .from("usage_snapshots")
      .update({ club_name: null, team_name: null, players: 0, sessions: 0, gps_rows: 0, tests: 0, player_names: [], updated_at: new Date().toISOString() })
      .eq("user_id", userId),
  ]);
  return !workspaceResult.error && !usageResult.error;
}

/* ------------------------------------------------------------------ */
/* Automatic cloud save                                                */
/* ------------------------------------------------------------------ */

let autoSyncUser: string | null = null;
let autoSyncTimer: ReturnType<typeof setTimeout> | null = null;
let unsubscribeAuto: Array<() => void> = [];

/**
 * Every change made in the browser (GPS import, test result, session, player)
 * is pushed to the cloud within a second, so an upload is never "only in this
 * browser" again.
 */
export function startWorkspaceAutoSync(userId: string) {
  if (isDemoActive()) return;
  if (hydratedUser !== userId) return;
  if (autoSyncUser === userId) return;
  stopWorkspaceAutoSync();
  autoSyncUser = userId;
  const schedule = () => {
    if (autoSyncTimer) clearTimeout(autoSyncTimer);
    autoSyncTimer = setTimeout(() => {
      autoSyncTimer = null;
      if (autoSyncUser) void syncWorkspace(autoSyncUser);
    }, 800);
  };
  const onReconnect = () => {
    if (autoSyncUser !== userId) return;
    if (hasOfflinePending(userId)) void syncWorkspace(userId);
  };
  window.addEventListener("online", onReconnect);
  unsubscribeAuto = [
    subscribeData(schedule),
    subscribeTests(schedule),
    () => window.removeEventListener("online", onReconnect),
  ];
  // Push anything captured while the connection was down.
  if (isOnline() && hasOfflinePending(userId)) void syncWorkspace(userId);
}

export function stopWorkspaceAutoSync() {
  if (autoSyncTimer) clearTimeout(autoSyncTimer);
  autoSyncTimer = null;
  unsubscribeAuto.forEach((off) => off());
  unsubscribeAuto = [];
  autoSyncUser = null;
}
