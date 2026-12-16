import { describe, expect, it } from "vitest";
import {
  DRILL_PRESETS,
  buildPresetDrawing,
  estimatePitchLoad,
  metersToPitchBox,
  pitchBoxToMeters,
  pitchInputFromPreset,
} from "./pitch-load";
import { nextPlayerNumber } from "./board-numbering";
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

describe("preset reset", () => {
  it("restores the selected 7v7 preset after its players, pitch and goals were edited", () => {
    const preset = DRILL_PRESETS.find((p) => p.id === "ssg-7v7")!;
    const edited = {
      ...pitchInputFromPreset(preset),
      teamA: 3,
      teamB: 2,
      lengthM: 50,
      widthM: 30,
      goalMode: "none" as const,
    };
    expect(edited).not.toEqual(pitchInputFromPreset(preset));

    const restored = pitchInputFromPreset(preset);
    expect(restored).toMatchObject({
      teamA: 7,
      teamB: 7,
      lengthM: 60,
      widthM: 44,
      gkA: 1,
      gkB: 1,
      goalMode: "standard",
    });
    const drawing = buildPresetDrawing(restored, preset.category);
    expect(drawing.tokens.filter((t) => t.kind === "player")).toHaveLength(14);
    expect(drawing.tokens.filter((t) => t.kind === "keeper")).toHaveLength(2);
    expect(drawing.tokens.filter((t) => t.kind === "goal")).toHaveLength(2);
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
describe("tactics board player numbering", () => {
  it("continues from the numbers already on the pitch instead of restarting at 1", () => {
    const preset = DRILL_PRESETS.find((p) => p.id === "poss-6v6")!;
    const drawing = buildPresetDrawing(preset, preset.category);
    expect(nextPlayerNumber(drawing.tokens, "#3b82f6")).toBe(7);
    expect(nextPlayerNumber(drawing.tokens, "#ef4444")).toBe(7);
  });

  it("starts at 1 on an empty board and after a team's highest number is deleted reuses it", () => {
    expect(nextPlayerNumber([], "#3b82f6")).toBe(1);
    const tokens = [1, 2, 3].map((n) => ({ kind: "player", color: "#3b82f6", label: String(n) }));
    expect(nextPlayerNumber(tokens.slice(0, 2), "#3b82f6")).toBe(3);
  });
});

describe("11v11 match preset", () => {
  it("sets out two full teams of 11 numbered 1 to 11", () => {
    const preset = DRILL_PRESETS.find((p) => p.id === "match-11v11")!;
    const drawing = buildPresetDrawing(preset, preset.category);
    const people = drawing.tokens.filter((t) => t.kind === "player" || t.kind === "keeper");
    expect(people).toHaveLength(22);
    const outfield = (color: string) =>
      people.filter((t) => t.kind === "player" && t.color === color).map((t) => Number(t.label)).sort((a, b) => a - b);
    expect(outfield("#3b82f6")).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(outfield("#ef4444")).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(people.filter((t) => t.kind === "keeper").map((t) => t.label)).toEqual(["1", "1"]);
    expect(nextPlayerNumber(drawing.tokens, "#3b82f6")).toBe(12);
  });
});
