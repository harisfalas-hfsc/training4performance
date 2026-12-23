import { describe, expect, it } from "vitest";
import type { GpsDay } from "@/data/performance";
import {
  CMJ_DROP_PCT,
  PLAN_TOLERANCE_PCT,
  autoBenchmark,
  briefingStatus,
  buildWeek,
  cmjBaseline,
  cmjChangePct,
  compensation,
  isCmjDrop,
  mdTagFor,
  normalizeScPlan,
  parseMdTag,
  pctOfMatch,
  resolveBenchmark,
  rtpStageIndex,
  tagLabel,
  targetMetres,
  weekStart,
} from "./periodization";

const gps = (date: string, playerId: string, minutes: number, distance: number, hsr: number, sprint: number, maxSpeed = 30): GpsDay => ({
  date, playerId, minutes, distance, hsr, sprint, maxSpeed, accel: 40, decel: 40, rpe: 7, status: "Full Training",
});

describe("match-day tags", () => {
  it("reads the labels the Training Designer already saves", () => {
    expect(parseMdTag("MD")).toBe("MD");
    expect(parseMdTag("MD -3")).toBe("MD-3");
    expect(parseMdTag("md+1")).toBe("MD+1");
    expect(parseMdTag("TRAINING")).toBeNull();
    expect(tagLabel("MD-3")).toBe("MD -3");
  });

  it("counts a normal Saturday-to-Saturday week", () => {
    const matches = ["2026-09-05", "2026-09-12"];
    expect(mdTagFor("2026-09-06", matches)).toBe("MD+1");
    expect(mdTagFor("2026-09-07", matches)).toBe("MD-5");
    expect(mdTagFor("2026-09-08", matches)).toBe("MD-4");
    expect(mdTagFor("2026-09-09", matches)).toBe("MD-3");
    expect(mdTagFor("2026-09-10", matches)).toBe("MD-2");
    expect(mdTagFor("2026-09-11", matches)).toBe("MD-1");
    expect(mdTagFor("2026-09-12", matches)).toBe("MD");
  });

  it("puts recovery then activation between two matches three days apart", () => {
    const matches = ["2026-09-06", "2026-09-09"];
    expect(mdTagFor("2026-09-07", matches)).toBe("MD+1");
    expect(mdTagFor("2026-09-08", matches)).toBe("MD-1");
  });

  it("gives a one-match week exactly one day off and a two-match week none", () => {
    const one = buildWeek("2026-09-07", "one-game", ["2026-09-05", "2026-09-12"]);
    expect(one.map((d) => d.tag)).toEqual(["OFF", "MD-4", "MD-3", "MD-2", "MD-1", "MD", "MD+1"]);
    const two = buildWeek("2026-09-07", "two-game", ["2026-09-06", "2026-09-09", "2026-09-13"]);
    expect(two.map((d) => d.tag)).toEqual(["MD+1", "MD-1", "MD", "MD+1", "MD-2", "MD-1", "MD"]);
    expect(weekStart("2026-09-13")).toBe("2026-09-07");
  });
});

describe("90-minute match benchmark", () => {
  it("scales a 60-minute match to 90 and ignores cameos under 45 minutes", () => {
    const rows = [gps("2026-09-05", "p1", 60, 7000, 500, 120), gps("2026-09-12", "p1", 20, 2500, 300, 90)];
    const b = autoBenchmark(rows, ["2026-09-05", "2026-09-12"]);
    expect(b).toMatchObject({ distance: 10500, hsr: 750, sprint: 180, matches: 1 });
  });

  it("uses manual numbers first, then own matches, then position mates, then typical values", () => {
    const squad = [
      { id: "p1", position: "W" as const },
      { id: "p2", position: "W" as const },
      { id: "p3", position: "CB" as const },
    ];
    const rows = [gps("2026-09-05", "p1", 90, 11000, 1100, 320, 33.4)];
    const matches = ["2026-09-05"];
    expect(resolveBenchmark(squad[0]!, squad, rows, matches)).toMatchObject({ source: "matches", distance: 11000, maxSpeed: 33.4 });
    expect(resolveBenchmark(squad[1]!, squad, rows, matches)).toMatchObject({ source: "position", distance: 11000 });
    expect(resolveBenchmark(squad[2]!, squad, rows, matches)).toMatchObject({ source: "reference", distance: 9800 });
    expect(resolveBenchmark(squad[0]!, squad, rows, matches, { hsr: 900 })).toMatchObject({ source: "manual", hsr: 900, distance: 11000 });
  });

  it("turns a session into a share of the match and a day target into metres", () => {
    expect(pctOfMatch(480, 650)).toBe(74);
    expect(targetMetres({ distancePct: 75, hsrPct: 75, sprintPct: 60 }, { distance: 10000, hsr: 800, sprint: 200 })).toEqual({
      distance: 7500, hsr: 600, sprint: 120,
    });
  });
});

describe("planned vs actual", () => {
  const target = { distance: 5200, hsr: 450, sprint: 100 };
  it(`flags a session more than ${PLAN_TOLERANCE_PCT}% above plan and tells the coach to reduce the next one`, () => {
    const over = compensation("MD-3", target, { distance: 7000, hsr: 700, sprint: 150 }, "MD-2");
    expect(over.level).toBe("over");
    expect(over.distancePct).toBe(35);
    expect(over.text).toContain("smaller pitches");
  });
  it("does not ask for smaller pitches when the next session is the match", () => {
    const over = compensation("MD-1", target, { distance: 7000, hsr: 700, sprint: 150 }, "MD");
    expect(over.text).toContain("The match is next");
    expect(over.text).not.toContain("smaller pitches");
  });
  it("stays quiet inside the tolerance", () => {
    expect(compensation("MD-3", target, { distance: 6200, hsr: 540, sprint: 100 }, "MD-2").level).toBe("ok");
  });
  it("does not ask to chase a shortfall the day before the match", () => {
    const under = compensation("MD-2", target, { distance: 3000, hsr: 200, sprint: 40 }, "MD-1");
    expect(under.level).toBe("under");
    expect(under.text).toContain("Do not chase");
  });
});

describe("jump-test readiness", () => {
  const jumps = [
    { date: "2026-09-01", value: 40 },
    { date: "2026-09-08", value: 42 },
    { date: "2026-09-15", value: 38 },
  ];
  it("uses the player's own last 30 days as his baseline", () => {
    expect(cmjBaseline(jumps, "2026-09-16")).toBe(40);
    expect(cmjBaseline([], "2026-09-16")).toBeNull();
  });
  it(`flags only a drop of more than ${CMJ_DROP_PCT}%`, () => {
    expect(isCmjDrop(cmjChangePct(36.8, 40))).toBe(false); // exactly -8%
    expect(isCmjDrop(cmjChangePct(36.4, 40))).toBe(true); // -9%
    expect(isCmjDrop(cmjChangePct(41, 40))).toBe(false);
  });
});

describe("morning briefing status", () => {
  it("is green with no flags", () => {
    expect(briefingStatus({ availability: "available", rtpStage: null, flags: [] })).toMatchObject({ status: "green", restriction: "Full training." });
  });
  it("is amber with a restriction when the legs are tired", () => {
    const r = briefingStatus({ availability: "available", rtpStage: null, flags: [{ kind: "jump", detail: "-9.4%" }] });
    expect(r.status).toBe("amber");
    expect(r.restriction).toContain("sprints");
  });
  it("keeps return-to-play stages 1 and 2 out of team training, stage 3 restricted", () => {
    expect(briefingStatus({ availability: "rehab", rtpStage: 1, flags: [] }).status).toBe("red");
    expect(briefingStatus({ availability: "individual", rtpStage: 2, flags: [] }).status).toBe("red");
    expect(briefingStatus({ availability: "partial", rtpStage: 3, flags: [] }).status).toBe("amber");
  });
  it("never lets a player in stages 1–3 be marked as full training", () => {
    const r = briefingStatus({ availability: "individual", rtpStage: 2, flags: [], override: { status: "green" } });
    expect(r.status).toBe("red");
    expect(r.locked).toBe(true);
    expect(r.overridden).toBe(false);
  });
  it("lets the coach restrict a healthy player and write his own instruction", () => {
    const r = briefingStatus({ availability: "available", rtpStage: null, flags: [], override: { status: "amber", note: "45 minutes only." } });
    expect(r).toMatchObject({ status: "amber", restriction: "45 minutes only.", overridden: true });
  });
  it("maps the stage names already stored on injury records", () => {
    expect(rtpStageIndex("Rehabilitation")).toBe(1);
    expect(rtpStageIndex("Partial Team Training")).toBe(3);
    expect(rtpStageIndex("Match Available")).toBe(5);
  });
});

describe("stored plan", () => {
  it("accepts an empty or old workspace without failing", () => {
    expect(normalizeScPlan(undefined).phases).toEqual([]);
    expect(normalizeScPlan({ phases: [{ id: "a", name: "Pre", kind: "pre-season", from: "2026-07-01", to: "2026-08-10" }] }).phases).toHaveLength(1);
    expect(normalizeScPlan({ weeks: [] }).weeks).toEqual({});
  });
});
