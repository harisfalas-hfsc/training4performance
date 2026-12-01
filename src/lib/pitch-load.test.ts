import { describe, expect, it } from "vitest";
import {
  DRILL_PRESETS,
  buildPresetDrawing,
  estimatePitchLoad,
  metersToPitchBox,
  pitchBoxToMeters,
} from "./pitch-load";
import { EXAMPLE_SPRINT_INPUT, calculateSprintProfile } from "./sprint-fv";

describe("pitch-load estimation (Dello Iacono 2023)", () => {
  it("calculates positive HSR and Sprint for a balanced 5v5 + 2 GKs SSG", () => {
    const est = estimatePitchLoad({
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
    });

    expect(est.areaM2).toBe(1408);
    expect(est.totalPlayers).toBe(12);
    expect(Math.round(est.areaPerPlayer)).toBe(117);
    expect(est.confidence).toBe("research");
    expect(est.hsrM).not.toBeNull();
    expect(est.hsrM!).toBeGreaterThan(0);
    expect(est.sprintM).not.toBeNull();
    expect(est.totalDistanceM).toBeGreaterThan(1000);
  });

  it("flags >50% team imbalance (e.g. 5v2 Rondo) as unsupported for HSR regression", () => {
    const est = estimatePitchLoad({
      lengthM: 12,
      widthM: 12,
      teamA: 5,
      teamB: 2,
      floaters: 0,
      gkA: 0,
      gkB: 0,
      sets: 3,
      minutesPerSet: 4,
      orientation: "possession",
      goalMode: "none",
    });

    expect(est.confidence).toBe("unsupported");
    expect(est.hsrM).toBeNull();
    expect(est.mechanicalLoad).toBe("Very High");
  });

  it("round-trips pitch meters to SVG box coordinates cleanly", () => {
    const box = metersToPitchBox(60, 44);
    const back = pitchBoxToMeters(box);
    expect(Math.abs(back.lengthM - 60)).toBeLessThanOrEqual(1);
    expect(Math.abs(back.widthM - 44)).toBeLessThanOrEqual(1);
  });

  it("builds valid board drawings for every 1-tap preset", () => {
    for (const preset of DRILL_PRESETS) {
      const drawing = buildPresetDrawing(preset, preset.category);
      expect(drawing.tokens.length).toBeGreaterThan(0);
      expect(drawing.shapes.some((s) => s.id === "playing-area-zone")).toBe(true);
    }
  });
});

describe("Force-Velocity sprint profiling (Morin & Samozino 2016)", () => {
  it("computes F0, V0, Pmax and low fit error for the example sprint", () => {
    const res = calculateSprintProfile(EXAMPLE_SPRINT_INPUT);
    expect(res).not.toBeNull();
    expect(res!.fitErrorM).toBeLessThan(0.3);
    expect(res!.f0).toBeGreaterThan(5);
    expect(res!.v0).toBeGreaterThan(6);
    expect(res!.pmax).toBeGreaterThan(10);
    expect(res!.coachingPoints.length).toBeGreaterThan(0);
  });

  it("rejects non-increasing split times", () => {
    const bad = calculateSprintProfile({
      ...EXAMPLE_SPRINT_INPUT,
      splits: [
        { distanceM: 5, timeS: 1.5 },
        { distanceM: 10, timeS: 1.2 },
        { distanceM: 15, timeS: 2.1 },
        { distanceM: 20, timeS: 2.8 },
      ],
    });
    expect(bad).toBeNull();
  });
});