import { useMemo, useRef, useState } from "react";
import { Download, RefreshCw, Sparkles } from "lucide-react";
import {
  DRILL_CATEGORIES,
  DRILL_PRESETS,
  FULL_PITCH_LENGTH_M,
  FULL_PITCH_WIDTH_M,
  buildPresetDrawing,
  estimatePitchLoad,
  metersToPitchBox,
  pitchBoxToMeters,
  type DrillCategoryId,
  type DrillPreset,
  type GoalMode,
  type PitchLoadEstimate,
  type PitchLoadInput,
} from "@/lib/pitch-load";
import type { BoardDrawing } from "@/components/tactics-board";
import { MethodologyButton } from "@/components/methodology-dialog";
import { exportDrillCardPng } from "@/lib/drill-card-export";
import { cn } from "@/lib/utils";

export interface PitchPresetSelection {
  preset?: DrillPreset;
  input: PitchLoadInput;
  estimate: PitchLoadEstimate;
  drawing: BoardDrawing;
}

const GOAL_MODES: { id: GoalMode; label: string }[] = [
  { id: "none", label: "No goals" },
  { id: "standard", label: "2 Full goals" },
  { id: "minigoals", label: "4 Mini-goals" },
  { id: "endzones", label: "End zones" },
];

export function PitchPresetDesigner({
  value,
  onChange,
  onApplyPreset,
  title = "Football Drill",
  description = "",
  boardSvgRef,
  showInteractivePitchPreview = false,
  layout = "horizontal",
}: {
  value: PitchLoadInput;
  onChange: (next: PitchLoadInput, estimate: PitchLoadEstimate, drawing: BoardDrawing) => void;
  onApplyPreset?: (sel: PitchPresetSelection) => void;
  title?: string;
  description?: string;
  boardSvgRef?: React.RefObject<SVGSVGElement | null>;
  /** When true (e.g. public calculator), renders an interactive drag-to-resize mini pitch right inside this panel. */
  showInteractivePitchPreview?: boolean;
  /** "sidebar" renders a compact vertical layout designed to sit beside the Tactics Board without scrolling. */
  layout?: "horizontal" | "sidebar";
}) {
  const isSidebar = layout === "sidebar";
  const [category, setCategory] = useState<DrillCategoryId>("ssg");
  const [activePresetId, setActivePresetId] = useState<string>("ssg-5v5");
  const previewSvgRef = useRef<SVGSVGElement | null>(null);
  const [draggingHandle, setDraggingHandle] = useState<"se" | "e" | "s" | null>(null);

  const presetsInCategory = useMemo(
    () => DRILL_PRESETS.filter((p) => p.category === category),
    [category],
  );

  const estimate = useMemo(() => estimatePitchLoad(value), [value]);

  const emit = (next: PitchLoadInput, cat: DrillCategoryId = category) => {
    const est = estimatePitchLoad(next);
    const drawing = buildPresetDrawing(next, cat);
    onChange(next, est, drawing);
  };

  const selectPreset = (preset: DrillPreset) => {
    setActivePresetId(preset.id);
    const next: PitchLoadInput = {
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
    const est = estimatePitchLoad(next);
    const drawing = buildPresetDrawing(next, preset.category);
    onChange(next, est, drawing);
    onApplyPreset?.({ preset, input: next, estimate: est, drawing });
  };

  const setGoalMode = (goalMode: GoalMode) => {
    const isScoring = goalMode === "standard" || goalMode === "minigoals";
    const gk = goalMode === "standard" ? 1 : 0;
    emit({
      ...value,
      goalMode,
      orientation: isScoring ? "scoring" : "possession",
      gkA: gk,
      gkB: gk,
    });
  };

  const handlePreviewPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingHandle || !previewSvgRef.current) return;
    const rect = previewSvgRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 1000;
    const y = ((e.clientY - rect.top) / rect.height) * 680;
    const cx = 500;
    const cy = 340;
    const currentBox = metersToPitchBox(value.lengthM, value.widthM);
    const nextW = draggingHandle === "s" ? currentBox.w : Math.max(75, Math.min(956, Math.abs(x - cx) * 2));
    const nextH = draggingHandle === "e" ? currentBox.h : Math.max(75, Math.min(636, Math.abs(y - cy) * 2));
    const { lengthM, widthM } = pitchBoxToMeters({ x: cx - nextW / 2, y: cy - nextH / 2, w: nextW, h: nextH });
    if (lengthM !== value.lengthM || widthM !== value.widthM) {
      emit({ ...value, lengthM, widthM });
    }
  };

  const previewBox = metersToPitchBox(value.lengthM, value.widthM);
  const previewDrawing = useMemo(() => buildPresetDrawing(value, category), [value, category]);

  return (
    <section className={cn(isSidebar ? "p-3" : "panel p-4")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Sparkles className="size-4 text-primary" />
          <h2 className="font-display text-xs font-semibold uppercase tracking-wide sm:text-sm">
            {isSidebar ? "1-Tap Presets" : "1-Tap Drill Presets & Live Pitch Load"}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <MethodologyButton topic="pitch-load" />
          <button
            type="button"
            onClick={() =>
              void exportDrillCardPng({
                title,
                description,
                input: value,
                estimate,
                svgElement: boardSvgRef?.current ?? previewSvgRef.current,
              })
            }
            className={cn(
              "inline-flex items-center gap-1 rounded-md bg-primary font-semibold text-primary-foreground transition-opacity hover:opacity-90",
              isSidebar ? "px-2 py-1 text-[0.7rem]" : "gap-1.5 px-3 py-1.5 text-xs",
            )}
          >
            <Download className="size-3.5" />
            <span>{isSidebar ? "PNG Card" : "WhatsApp / PNG Card"}</span>
          </button>
        </div>
      </div>

      {/* Row 1: 1-Tap Category */}
      <div className={cn("flex flex-wrap gap-1.5", isSidebar ? "mt-2.5" : "mt-3")}>
        {DRILL_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => {
              setCategory(c.id);
              const first = DRILL_PRESETS.find((p) => p.category === c.id);
              if (first) selectPreset(first);
            }}
            className={cn(
              "rounded-md border font-semibold transition-colors",
              isSidebar ? "px-2 py-1 text-[0.7rem]" : "px-3 py-1.5 text-xs",
              category === c.id
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-surface-2 text-muted-foreground hover:border-primary hover:text-foreground",
            )}
          >
            {c.label}
          </button>
        ))}
      </div>

      {/* Row 2: 1-Tap Format */}
      <div className={cn("flex flex-wrap items-center gap-1.5", isSidebar ? "mt-2" : "mt-2.5")}>
        <span className="eyebrow mr-1">Format:</span>
        {presetsInCategory.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => selectPreset(p)}
            className={cn(
              "rounded-md border font-medium transition-colors",
              isSidebar ? "px-2 py-0.5 text-[0.7rem]" : "px-2.5 py-1 text-xs",
              activePresetId === p.id
                ? "border-primary bg-primary/15 text-primary"
                : "border-border text-muted-foreground hover:border-primary hover:text-foreground",
            )}
          >
            {p.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => emit(value)}
          title="Reload players & cones onto pitch"
          className="ml-auto inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[0.7rem] text-muted-foreground hover:border-primary hover:text-primary"
        >
          <RefreshCw className="size-3" /> {isSidebar ? "Reset" : "Reset layout"}
        </button>
      </div>

      {/* Row 3: Goalposts, Floaters, Players & Active Time */}
      <div
        className={cn(
          "mt-2.5 grid rounded-lg border border-border bg-surface-2/50",
          isSidebar ? "gap-2.5 p-2.5 grid-cols-1" : "mt-3 gap-3 p-3 sm:grid-cols-2 lg:grid-cols-4",
        )}
      >
        <div>
          <span className="eyebrow block">Goalposts</span>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {GOAL_MODES.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setGoalMode(g.id)}
                className={cn(
                  "rounded border px-2 py-1 text-[0.7rem] font-medium transition-colors",
                  value.goalMode === g.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-muted-foreground hover:text-foreground",
                )}
              >
                {g.label}
              </button>
            ))}
          </div>
        </div>

        <div className={cn(isSidebar && "grid grid-cols-1 gap-2.5")}>
          <div>
          <span className="eyebrow block">Players &amp; Neutrals</span>
          <div className="mt-1.5 flex items-center gap-1.5">
            <input
              type="number"
              min={1}
              max={11}
              aria-label="Team A players"
              className="control w-14 text-center"
              value={value.teamA}
              onChange={(e) => emit({ ...value, teamA: Math.max(1, Math.min(11, Number(e.target.value) || 1)) })}
            />
            <span className="text-xs font-semibold text-muted-foreground">v</span>
            <input
              type="number"
              min={0}
              max={11}
              aria-label="Team B players"
              className="control w-14 text-center"
              value={value.teamB}
              onChange={(e) => emit({ ...value, teamB: Math.max(0, Math.min(11, Number(e.target.value) || 0)) })}
            />
            <div className="ml-1 flex gap-1">
              {[0, 1, 2].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => emit({ ...value, floaters: n })}
                  className={cn(
                    "rounded border px-1.5 py-1 text-[0.7rem] font-medium",
                    value.floaters === n
                      ? "border-primary bg-primary/15 text-primary"
                      : "border-border bg-background text-muted-foreground",
                  )}
                >
                  {n === 0 ? "0N" : `+${n}N`}
                </button>
              ))}
            </div>
          </div>
          </div>
        </div>

        <div className={cn(isSidebar ? "grid grid-cols-2 gap-2" : "contents")}>
        <div>
          <span className="eyebrow block">{isSidebar ? "Pitch (L × W m)" : "Pitch size (Length × Width m)"}</span>
          <div className="mt-1.5 flex items-center gap-1.5">
            <input
              type="number"
              min={8}
              max={FULL_PITCH_LENGTH_M}
              aria-label="Pitch length in meters"
              className={cn("control text-center", isSidebar ? "w-14 px-1" : "w-16")}
              value={value.lengthM}
              onChange={(e) =>
                emit({ ...value, lengthM: Math.max(8, Math.min(FULL_PITCH_LENGTH_M, Number(e.target.value) || 8)) })
              }
            />
            <span className="text-xs text-muted-foreground">×</span>
            <input
              type="number"
              min={8}
              max={FULL_PITCH_WIDTH_M}
              aria-label="Pitch width in meters"
              className={cn("control text-center", isSidebar ? "w-14 px-1" : "w-16")}
              value={value.widthM}
              onChange={(e) =>
                emit({ ...value, widthM: Math.max(8, Math.min(FULL_PITCH_WIDTH_M, Number(e.target.value) || 8)) })
              }
            />
            {!isSidebar ? <span className="text-xs text-muted-foreground">m</span> : null}
          </div>
        </div>

        <div>
          <span className="eyebrow block">{isSidebar ? "Sets × Min" : "Sets × Active minutes"}</span>
          <div className="mt-1.5 flex items-center gap-1.5">
            <input
              type="number"
              min={1}
              max={20}
              aria-label="Number of sets"
              className={cn("control text-center", isSidebar ? "w-12 px-1" : "w-14")}
              value={value.sets}
              onChange={(e) => emit({ ...value, sets: Math.max(1, Math.min(20, Number(e.target.value) || 1)) })}
            />
            <span className="text-xs text-muted-foreground">×</span>
            <input
              type="number"
              min={1}
              max={45}
              aria-label="Minutes per set"
              className={cn("control text-center", isSidebar ? "w-12 px-1" : "w-16")}
              value={value.minutesPerSet}
              onChange={(e) =>
                emit({ ...value, minutesPerSet: Math.max(1, Math.min(45, Number(e.target.value) || 1)) })
              }
            />
            {!isSidebar ? <span className="text-xs text-muted-foreground">min</span> : null}
          </div>
        </div>
        </div>
      </div>

      {/* Optional Interactive Drag-to-Resize Mini Pitch (used on Public Calculator) */}
      {showInteractivePitchPreview ? (
        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between text-xs text-muted-foreground">
            <span>Drag the yellow corner or edge handles on the pitch to resize length &amp; width live</span>
            <span className="font-mono font-semibold text-foreground">
              {value.lengthM}m × {value.widthM}m ({estimate.areaM2} m²)
            </span>
          </div>
          <div className="overflow-hidden rounded-lg border border-border bg-pitch">
            <svg
              ref={previewSvgRef}
              viewBox="0 0 1000 680"
              className="block w-full select-none"
              style={{ touchAction: draggingHandle ? "none" : "pan-y" }}
              onPointerMove={handlePreviewPointerMove}
              onPointerUp={() => setDraggingHandle(null)}
              onPointerLeave={() => setDraggingHandle(null)}
            >
              <rect x="0" y="0" width="1000" height="680" fill="var(--color-pitch)" />
              {/* Standard 105x68 outer pitch lines */}
              <rect x="22" y="22" width="956" height="636" fill="none" stroke="var(--color-pitch-line)" strokeWidth="3" />
              <line x1="500" y1="22" x2="500" y2="658" stroke="var(--color-pitch-line)" strokeWidth="3" />
              <circle cx="500" cy="340" r="82" fill="none" stroke="var(--color-pitch-line)" strokeWidth="3" />
              <rect x="22" y="140" width="150" height="400" fill="none" stroke="var(--color-pitch-line)" strokeWidth="3" />
              <rect x="828" y="140" width="150" height="400" fill="none" stroke="var(--color-pitch-line)" strokeWidth="3" />

              {/* Resizable active playing area */}
              <rect
                x={previewBox.x}
                y={previewBox.y}
                width={previewBox.w}
                height={previewBox.h}
                fill="#facc15"
                fillOpacity="0.16"
                stroke="#facc15"
                strokeWidth="4"
                strokeDasharray="14 8"
              />

              {/* Tokens */}
              {previewDrawing.tokens.map((t) => (
                <g key={t.id} transform={`translate(${t.x} ${t.y})`}>
                  {t.kind === "player" || t.kind === "keeper" ? (
                    <>
                      <circle r="16" fill={t.color} stroke="#0b1a14" strokeWidth="2.5" />
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill={t.color === "#f8fafc" || t.color === "#eab308" ? "#0f172a" : "#ffffff"}
                        fontSize="12"
                        fontWeight="700"
                      >
                        {t.label ?? ""}
                      </text>
                    </>
                  ) : t.kind === "ball" ? (
                    <circle r="10" fill="#ffffff" stroke="#0f172a" strokeWidth="2" />
                  ) : t.kind === "goal" || t.kind === "minigoal" ? (
                    <rect
                      x="-6"
                      y={t.kind === "goal" ? -34 : -18}
                      width="12"
                      height={t.kind === "goal" ? 68 : 36}
                      rx="3"
                      fill="#ffffff"
                      stroke="#0f172a"
                      strokeWidth="2"
                    />
                  ) : (
                    <polygon points="0,-12 9,9 -9,9" fill={t.color} stroke="#0f172a" strokeWidth="1.5" />
                  )}
                </g>
              ))}

              {/* Dimension labels on box */}
              <text
                x={previewBox.x + previewBox.w / 2}
                y={Math.max(44, previewBox.y - 10)}
                textAnchor="middle"
                fill="#fef08a"
                fontSize="18"
                fontWeight="700"
              >
                {value.lengthM} m
              </text>
              <text
                x={Math.min(960, previewBox.x + previewBox.w + 32)}
                y={previewBox.y + previewBox.h / 2}
                textAnchor="middle"
                fill="#fef08a"
                fontSize="18"
                fontWeight="700"
              >
                {value.widthM} m
              </text>

              {/* Interactive drag handles (SE corner, East edge, South edge) */}
              <circle
                cx={previewBox.x + previewBox.w}
                cy={previewBox.y + previewBox.h}
                r="14"
                fill="#facc15"
                stroke="#0f172a"
                strokeWidth="3"
                style={{ cursor: "nwse-resize" }}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDraggingHandle("se");
                }}
              />
              <rect
                x={previewBox.x + previewBox.w - 8}
                y={previewBox.y + previewBox.h / 2 - 18}
                width="16"
                height="36"
                rx="4"
                fill="#facc15"
                stroke="#0f172a"
                strokeWidth="2"
                style={{ cursor: "ew-resize" }}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDraggingHandle("e");
                }}
              />
              <rect
                x={previewBox.x + previewBox.w / 2 - 18}
                y={previewBox.y + previewBox.h - 8}
                width="36"
                height="16"
                rx="4"
                fill="#facc15"
                stroke="#0f172a"
                strokeWidth="2"
                style={{ cursor: "ns-resize" }}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDraggingHandle("s");
                }}
              />
            </svg>
          </div>
        </div>
      ) : null}

      {/* Live Estimated Physical Target Strip */}
      <div className={cn("mt-2.5 grid gap-2", isSidebar ? "grid-cols-2" : "mt-3 sm:grid-cols-2 lg:grid-cols-5")}>
        <div className={cn("rounded-lg border border-border bg-background", isSidebar ? "p-2" : "p-2.5")}>
          <p className="eyebrow">Area / Player</p>
          <p className={cn("mt-0.5 font-display font-bold tabular-nums text-foreground", isSidebar ? "text-base" : "text-lg")}>
            {Math.round(estimate.areaPerPlayer)} m²
          </p>
          <p className="text-[0.68rem] text-muted-foreground">
            {estimate.areaM2} m² · {estimate.totalPlayers} players
          </p>
        </div>

        <div className={cn("rounded-lg border border-border bg-background", isSidebar ? "p-2" : "p-2.5")}>
          <p className="eyebrow">{isSidebar ? "Est. HSR" : "Est. HSR (19.8–25.2)"}</p>
          <p className={cn("mt-0.5 font-display font-bold tabular-nums text-primary", isSidebar ? "text-base" : "text-lg")}>
            {estimate.hsrM !== null ? `${estimate.hsrM} m` : "—"}
          </p>
          <p className="text-[0.68rem] text-muted-foreground">
            {estimate.hsrRateMPerMin !== null ? `${estimate.hsrRateMPerMin} m/min` : "Outside model"}
          </p>
        </div>

        <div className={cn("rounded-lg border border-border bg-background", isSidebar ? "p-2" : "p-2.5")}>
          <p className="eyebrow">{isSidebar ? "Est. Sprints" : "Est. Sprints (>25.2)"}</p>
          <p className={cn("mt-0.5 font-display font-bold tabular-nums text-foreground", isSidebar ? "text-base" : "text-lg")}>
            {estimate.sprintM !== null ? `${estimate.sprintM} m` : "—"}
          </p>
          <p className="text-[0.68rem] text-muted-foreground">per outfield player</p>
        </div>

        <div className={cn("rounded-lg border border-border bg-background", isSidebar ? "p-2" : "p-2.5")}>
          <p className="eyebrow">{isSidebar ? "Total Dist." : "Est. Total Distance"}</p>
          <p className={cn("mt-0.5 font-display font-bold tabular-nums text-foreground", isSidebar ? "text-base" : "text-lg")}>
            {estimate.totalDistanceM.toLocaleString()} m
          </p>
          <p className="text-[0.68rem] text-muted-foreground">{estimate.activeMinutes} active min</p>
        </div>

        <div className={cn("rounded-lg border border-border bg-background", isSidebar ? "col-span-2 p-2" : "p-2.5")}>
          <p className="eyebrow">Load Profile</p>
          <p className={cn("mt-0.5 font-display font-bold text-foreground", isSidebar ? "text-base" : "text-lg")}>{estimate.intensity}</p>
          <p className="text-[0.68rem] text-muted-foreground">Mech. load: {estimate.mechanicalLoad}</p>
        </div>
      </div>

      <p className="mt-2 text-[0.7rem] text-muted-foreground">
        <span className="font-semibold uppercase text-foreground">{estimate.confidence}:</span> {estimate.note}
      </p>
    </section>
  );
}