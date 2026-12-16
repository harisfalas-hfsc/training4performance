import type * as React from "react";
import { nextPlayerNumber } from "@/lib/board-numbering";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowUpRight,
  Circle as CircleIcon,
  Spline,
  Waves,
  RefreshCw,
  Download,
  Eraser,
  Maximize2,
  Minimize2,
  MousePointer2,
  Minus,
  Pencil,
  RotateCcw,
  RotateCw,
  Shapes,
  Square,
  Trash2,
  Type as TypeIcon,
  Undo2,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { metersToPitchBox, pitchBoxToMeters } from "@/lib/pitch-load";


/* ------------------------------------------------------------------ */
/* types                                                               */
/* ------------------------------------------------------------------ */

export type Orientation = "portrait" | "landscape";

type Tool =
  | "select"
  | "arrow"
  | "dashed"
  | "zigzag"
  | "curve"
  | "line"
  | "pen"
  | "penArrow"
  | "loop"
  | "zone"
  | "circle"
  | "text"
  | "erase";

type TokenKind =
  | "player"
  | "keeper"
  | "ball"
  | "cone"
  | "disc"
  | "spot"
  | "pole"
  | "ladder"
  | "hurdle"
  | "ring"
  | "gate"
  | "rebounder"
  | "mannequin"
  | "minigoal"
  | "goal"
  | "label";

export interface BoardToken {
  id: string;
  kind: TokenKind;
  x: number;
  y: number;
  color: string;
  label?: string | undefined;
  rotation?: number | undefined;
}

const ROTATABLE_KINDS = new Set<TokenKind>([
  "goal",
  "minigoal",
  "hurdle",
  "ladder",
  "pole",
  "mannequin",
  "gate",
  "rebounder",
  "cone",
  "label",
]);

const TOKEN_LABELS: Record<TokenKind, string> = {
  player: "Player",
  keeper: "Goalkeeper",
  ball: "Ball",
  cone: "Tall cone",
  disc: "Disc cone",
  spot: "Spot marker",
  pole: "Pole / stick",
  ladder: "Agility ladder",
  hurdle: "Hurdle",
  ring: "Agility ring",
  gate: "Timing gate",
  rebounder: "Rebounder",
  mannequin: "Mannequin",
  minigoal: "Mini goal",
  goal: "Full goal",
  label: "Text label",
};

function normDeg(deg: number): number {
  return ((Math.round(deg) % 360) + 360) % 360;
}

export interface BoardShape {
  id: string;
  tool: Exclude<Tool, "select" | "erase" | "text">;
  color: string;
  points: { x: number; y: number }[];
  /** Rotation around the shape centre, used by the adjustable drill area. */
  rotation?: number;
  /** Preset areas default to white until the coach explicitly picks a colour. */
  customColor?: boolean;
}

type Snapshot = { tokens: BoardToken[]; shapes: BoardShape[] };

type BoxRect = { x: number; y: number; w: number; h: number };

function rotatePoint(x: number, y: number, cx: number, cy: number, degrees: number) {
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const dx = x - cx;
  const dy = y - cy;
  return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
}

function tokensInBox(tokens: BoardToken[], box: BoxRect, rotation = 0, pad = 28) {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  return tokens.filter((token) => {
    const local = rotatePoint(token.x, token.y, cx, cy, -rotation);
    return (
      local.x >= box.x - pad &&
      local.x <= box.x + box.w + pad &&
      local.y >= box.y - pad &&
      local.y <= box.y + box.h + pad
    );
  });
}

/* ------------------------------------------------------------------ */
/* palette                                                             */
/* ------------------------------------------------------------------ */

const TEAM_COLORS = [
  { id: "home", label: "Home", value: "#3b82f6" },
  { id: "away", label: "Away", value: "#ef4444" },
  { id: "bib", label: "Bibs", value: "#eab308" },
  { id: "neutral", label: "Neutral", value: "#f8fafc" },
  { id: "gk", label: "Keeper", value: "#22c55e" },
] as const;

const DRAW_COLORS = ["#f8fafc", "#facc15", "#ef4444", "#3b82f6", "#111827"];

const PLAYER_ITEMS: { kind: TokenKind; label: string; color?: string }[] = [
  { kind: "player", label: "Home player", color: "#3b82f6" },
  { kind: "player", label: "Away player", color: "#ef4444" },
  { kind: "player", label: "Bib player", color: "#eab308" },
  { kind: "player", label: "Neutral player", color: "#f8fafc" },
  { kind: "keeper", label: "Goalkeeper", color: "#22c55e" },
  { kind: "ball", label: "Ball", color: "#f8fafc" },
];

const EQUIPMENT_ITEMS: { kind: TokenKind; label: string; color?: string }[] = [
  { kind: "cone", label: "Tall cone", color: "#facc15" },
  { kind: "cone", label: "Tall cone red", color: "#ef4444" },
  { kind: "disc", label: "Disc cone", color: "#facc15" },
  { kind: "disc", label: "Disc cone blue", color: "#3b82f6" },
  { kind: "spot", label: "Spot marker", color: "#f97316" },
  { kind: "pole", label: "Pole / stick", color: "#facc15" },
  { kind: "hurdle", label: "Hurdle", color: "#facc15" },
  { kind: "ladder", label: "Ladder", color: "#facc15" },
  { kind: "ring", label: "Agility ring", color: "#facc15" },
  { kind: "gate", label: "Timing gate", color: "#38bdf8" },
  { kind: "rebounder", label: "Rebounder", color: "#e2e8f0" },
  { kind: "mannequin", label: "Mannequin", color: "#facc15" },
  { kind: "minigoal", label: "Mini goal", color: "#e2e8f0" },
  { kind: "goal", label: "Full goal", color: "#e2e8f0" },
];

const TOOLS: { id: Tool; label: string; icon: typeof MousePointer2 }[] = [
  { id: "select", label: "Move", icon: MousePointer2 },
  { id: "arrow", label: "Run / pass arrow", icon: ArrowUpRight },
  { id: "dashed", label: "Dashed arrow (pass)", icon: ArrowUpRight },
  { id: "zigzag", label: "Zigzag run (dribble)", icon: Waves },
  { id: "curve", label: "Curved run", icon: Spline },
  { id: "loop", label: "Loop / circle run", icon: RefreshCw },
  { id: "line", label: "Line", icon: Minus },
  { id: "penArrow", label: "Freehand run (arrow)", icon: Pencil },
  { id: "zone", label: "Zone", icon: Square },
  { id: "circle", label: "Circle", icon: CircleIcon },
  { id: "text", label: "Text", icon: TypeIcon },
  { id: "erase", label: "Erase", icon: Eraser },
];

/* ------------------------------------------------------------------ */
/* pitch geometry                                                      */
/* ------------------------------------------------------------------ */

const DIMS: Record<Orientation, { w: number; h: number }> = {
  portrait: { w: 680, h: 1000 },
  landscape: { w: 1000, h: 680 },
};

export type PitchView = "full" | "half";
export type FieldType = "football" | "blank";

const VIEWS: { id: PitchView; label: string }[] = [
  { id: "full", label: "Full pitch" },
  { id: "half", label: "Half pitch" },
];

const FIELDS: { id: FieldType; label: string }[] = [
  { id: "football", label: "Football 11v11" },
  { id: "blank", label: "Blank field" },
];

/* Legacy drawings may still carry retired options; fall back to the
   supported ones so old saved boards keep opening. */
function normView(v: unknown): PitchView {
  return v === "half" ? "half" : "full";
}
function normField(f: unknown): FieldType {
  return f === "blank" ? "blank" : "football";
}

/** Visible area of the base pitch for the chosen view. */
function viewBoxFor(orientation: Orientation, view: PitchView) {
  const { w, h } = DIMS[orientation];
  if (view === "full") return { x: 0, y: 0, w, h };
  if (orientation === "portrait") return { x: 0, y: 0, w, h: h / 2 };
  return { x: 0, y: 0, w: w / 2, h };
}

function PitchMarkings({
  orientation,
  field,
  vb,
}: {
  orientation: Orientation;
  field: FieldType;
  vb: { x: number; y: number; w: number; h: number };
}) {
  const { w, h } = DIMS[orientation];
  const m = 26;
  const line = "var(--color-pitch-line)";
  const common = { fill: "none", stroke: line, strokeWidth: 3 } as const;
  const long = orientation === "portrait" ? h : w;
  const short = orientation === "portrait" ? w : h;
  const boxDepth = long * 0.15;
  const boxWidth = short * 0.62;
  const goalDepth = long * 0.05;
  const goalWidth = short * 0.3;
  const spot = long * 0.1;
  const r = short * 0.16;

  /* Boundary hugs the visible area so the half view reads as a real
     playing surface instead of a cropped full pitch. */
  const boundary = (
    <rect x={vb.x + m} y={vb.y + m} width={vb.w - m * 2} height={vb.h - m * 2} {...common} />
  );

  const el: React.ReactNode[] = [];

  if (field === "blank") return <g pointerEvents="none">{boundary}</g>;





  if (orientation === "portrait") {
    const cx = w / 2;
    el.push(<line key="half" x1={m} y1={h / 2} x2={w - m} y2={h / 2} {...common} />);
    el.push(<circle key="cc" cx={cx} cy={h / 2} r={r} {...common} />);
    el.push(<circle key="cs" cx={cx} cy={h / 2} r={5} fill={line} stroke="none" />);
    for (const top of [true, false]) {
      const yBox = top ? m : h - m - boxDepth;
      const yGoal = top ? m : h - m - goalDepth;
      const ySpot = top ? m + spot : h - m - spot;
      el.push(
        <rect key={`b${top}`} x={cx - boxWidth / 2} y={yBox} width={boxWidth} height={boxDepth} {...common} />,
        <rect key={`g${top}`} x={cx - goalWidth / 2} y={yGoal} width={goalWidth} height={goalDepth} {...common} />,
        <circle key={`s${top}`} cx={cx} cy={ySpot} r={5} fill={line} stroke="none" />,
        <path
          key={`a${top}`}
          d={
            top
              ? `M ${cx - r * 0.72} ${m + boxDepth} A ${r} ${r} 0 0 0 ${cx + r * 0.72} ${m + boxDepth}`
              : `M ${cx - r * 0.72} ${h - m - boxDepth} A ${r} ${r} 0 0 1 ${cx + r * 0.72} ${h - m - boxDepth}`
          }
          {...common}
        />,
      );
    }
  } else {
    const cy = h / 2;
    el.push(<line key="half" x1={w / 2} y1={m} x2={w / 2} y2={h - m} {...common} />);
    el.push(<circle key="cc" cx={w / 2} cy={cy} r={r} {...common} />);
    el.push(<circle key="cs" cx={w / 2} cy={cy} r={5} fill={line} stroke="none" />);
    for (const left of [true, false]) {
      const xBox = left ? m : w - m - boxDepth;
      const xGoal = left ? m : w - m - goalDepth;
      const xSpot = left ? m + spot : w - m - spot;
      el.push(
        <rect key={`b${left}`} x={xBox} y={cy - boxWidth / 2} width={boxDepth} height={boxWidth} {...common} />,
        <rect key={`g${left}`} x={xGoal} y={cy - goalWidth / 2} width={goalDepth} height={goalWidth} {...common} />,
        <circle key={`s${left}`} cx={xSpot} cy={cy} r={5} fill={line} stroke="none" />,
        <path
          key={`a${left}`}
          d={
            left
              ? `M ${m + boxDepth} ${cy - r * 0.72} A ${r} ${r} 0 0 1 ${m + boxDepth} ${cy + r * 0.72}`
              : `M ${w - m - boxDepth} ${cy - r * 0.72} A ${r} ${r} 0 0 0 ${w - m - boxDepth} ${cy + r * 0.72}`
          }
          {...common}
        />,
      );
    }
  }
  return (
    <g pointerEvents="none">
      <g clipPath="url(#t4p-pitch-clip)">{el}</g>
      {boundary}
    </g>
  );


}

/* ------------------------------------------------------------------ */
/* token rendering                                                     */
/* ------------------------------------------------------------------ */

function TokenShape({ token }: { token: BoardToken }) {
  const c = token.color;
  switch (token.kind) {
    case "player":
    case "keeper":
      return (
        <g>
          <circle r={20} fill={c} stroke="#0b1a14" strokeWidth={2.5} />
          <text
            y={6}
            textAnchor="middle"
            fontSize={19}
            fontWeight={700}
            fill={c === "#f8fafc" || c === "#eab308" || c === "#facc15" ? "#0b1a14" : "#ffffff"}
          >
            {token.label ?? ""}
          </text>
        </g>
      );
    case "ball":
      return (
        <g>
          <circle r={11} fill="#f8fafc" stroke="#0b1a14" strokeWidth={2} />
          <path d="M0,-6 L5,-2 L3,4 L-3,4 L-5,-2 Z" fill="#0b1a14" />
        </g>
      );
    case "cone":
      return (
        <g>
          <path d="M0,-18 L11,14 L-11,14 Z" fill={c} stroke="#0b1a14" strokeWidth={2} />
          <rect x={-14} y={13} width={28} height={5} rx={2} fill={c} stroke="#0b1a14" strokeWidth={1.5} />
        </g>
      );
    case "disc":
      return (
        <g>
          <ellipse rx={16} ry={7} fill={c} stroke="#0b1a14" strokeWidth={2} />
          <ellipse cy={-4} rx={8} ry={4} fill={c} stroke="#0b1a14" strokeWidth={1.5} />
        </g>
      );
    case "spot":
      return (
        <g>
          <circle r={13} fill={c} stroke="#0b1a14" strokeWidth={2} />
          <circle r={6} fill="none" stroke="#0b1a14" strokeWidth={1.5} strokeOpacity={0.55} />
        </g>
      );
    case "pole":
      return (
        <g>
          <line x1={0} y1={-24} x2={0} y2={16} stroke="#0b1a14" strokeWidth={6} strokeLinecap="round" />
          <line x1={0} y1={-24} x2={0} y2={16} stroke={c} strokeWidth={3.5} strokeLinecap="round" />
          <circle cy={-24} r={3.5} fill="#ffffff" stroke="#0b1a14" strokeWidth={1.2} />
          <ellipse cy={17} rx={10} ry={4} fill={c} stroke="#0b1a14" strokeWidth={1.5} />
        </g>
      );
    case "ladder":
      return (
        <g fill="none">
          <rect x={-13} y={-24} width={26} height={48} stroke="#0b1a14" strokeWidth={4.5} />
          <rect x={-13} y={-24} width={26} height={48} stroke={c} strokeWidth={2.5} />
          <line x1={-13} y1={-12} x2={13} y2={-12} stroke={c} strokeWidth={2.8} />
          <line x1={-13} y1={0} x2={13} y2={0} stroke={c} strokeWidth={2.8} />
          <line x1={-13} y1={12} x2={13} y2={12} stroke={c} strokeWidth={2.8} />
        </g>
      );
    case "hurdle":
      return (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M-16,14 L-16,-10 L16,-10 L16,14" stroke="#0b1a14" strokeWidth={5.5} />
          <path d="M-16,14 L-16,-10 L16,-10 L16,14" stroke={c} strokeWidth={3.2} />
          <line x1={-22} y1={14} x2={-10} y2={14} stroke={c} strokeWidth={3.5} />
          <line x1={10} y1={14} x2={22} y2={14} stroke={c} strokeWidth={3.5} />
        </g>
      );
    case "ring":
      return (
        <g fill="none">
          <circle r={17} stroke="#0b1a14" strokeWidth={6.5} />
          <circle r={17} stroke={c} strokeWidth={4} />
        </g>
      );
    case "gate":
      return (
        <g>
          <line x1={-24} y1={0} x2={24} y2={0} stroke="#ef4444" strokeWidth={2.4} strokeDasharray="5 4" />
          <circle cx={-24} cy={0} r={7} fill={c} stroke="#0b1a14" strokeWidth={2} />
          <circle cx={24} cy={0} r={7} fill={c} stroke="#0b1a14" strokeWidth={2} />
          <circle cx={-24} cy={0} r={2.2} fill="#0b1a14" />
          <circle cx={24} cy={0} r={2.2} fill="#0b1a14" />
        </g>
      );
    case "rebounder":
      return (
        <g>
          <line x1={-16} y1={4} x2={-12} y2={-12} stroke="#0b1a14" strokeWidth={3} strokeLinecap="round" />
          <line x1={16} y1={4} x2={12} y2={-12} stroke="#0b1a14" strokeWidth={3} strokeLinecap="round" />
          <rect x={-24} y={2} width={48} height={9} rx={2} fill={c} stroke="#0b1a14" strokeWidth={2} />
          <line x1={-20} y1={6.5} x2={20} y2={6.5} stroke="#0052B4" strokeWidth={2} />
        </g>
      );
    case "mannequin":
      return (
        <g>
          <path d="M0,-22 C8,-22 10,-12 10,0 L10,16 L-10,16 L-10,0 C-10,-12 -8,-22 0,-22 Z" fill={c} stroke="#0b1a14" strokeWidth={2} />
          <line x1={0} y1={16} x2={0} y2={22} stroke="#0b1a14" strokeWidth={3} />
        </g>
      );
    case "minigoal":
      return (
        <g>
          <rect x={-26} y={-10} width={52} height={20} fill={c} fillOpacity={0.35} stroke="none" />
          <g stroke="#0b1a14" strokeOpacity={0.35} strokeWidth={1.2}>
            <line x1={-13} y1={-10} x2={-13} y2={10} />
            <line x1={0} y1={-10} x2={0} y2={10} />
            <line x1={13} y1={-10} x2={13} y2={10} />
            <line x1={-26} y1={0} x2={26} y2={0} />
          </g>
          <path d="M-26,10 L-26,-10 L26,-10 L26,10" fill="none" stroke="#0b1a14" strokeWidth={5} strokeLinejoin="round" />
          <path d="M-26,10 L-26,-10 L26,-10 L26,10" fill="none" stroke="#ffffff" strokeWidth={2.8} strokeLinejoin="round" />
          <circle cx={-26} cy={10} r={3.5} fill="#ffffff" stroke="#0b1a14" strokeWidth={1.5} />
          <circle cx={26} cy={10} r={3.5} fill="#ffffff" stroke="#0b1a14" strokeWidth={1.5} />
        </g>
      );
    case "goal":
      return (
        <g>
          <rect x={-46} y={-13} width={92} height={26} fill={c} fillOpacity={0.35} stroke="none" />
          <g stroke="#0b1a14" strokeOpacity={0.35} strokeWidth={1.2}>
            <line x1={-30} y1={-13} x2={-30} y2={13} />
            <line x1={-15} y1={-13} x2={-15} y2={13} />
            <line x1={0} y1={-13} x2={0} y2={13} />
            <line x1={15} y1={-13} x2={15} y2={13} />
            <line x1={30} y1={-13} x2={30} y2={13} />
            <line x1={-46} y1={-4} x2={46} y2={-4} />
            <line x1={-46} y1={4} x2={46} y2={4} />
          </g>
          <path d="M-46,13 L-46,-13 L46,-13 L46,13" fill="none" stroke="#0b1a14" strokeWidth={6} strokeLinejoin="round" />
          <path d="M-46,13 L-46,-13 L46,-13 L46,13" fill="none" stroke="#ffffff" strokeWidth={3.4} strokeLinejoin="round" />
          <circle cx={-46} cy={13} r={4.2} fill="#ffffff" stroke="#0b1a14" strokeWidth={1.6} />
          <circle cx={46} cy={13} r={4.2} fill="#ffffff" stroke="#0b1a14" strokeWidth={1.6} />
        </g>
      );
    case "label":
      return (
        <g>
          <text textAnchor="middle" y={6} fontSize={26} fontWeight={700} fill={c} stroke="#0b1a14" strokeWidth={0.8}>
            {token.label}
          </text>
        </g>
      );
  }
}

function shapePath(s: BoardShape) {
  const p = s.points;
  if (p.length < 2) return "";
  if (s.tool === "pen" || s.tool === "penArrow")
    return p.map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x} ${pt.y}`).join(" ");
  const a = p[0]!;
  const b = p[p.length - 1]!;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;

  if (s.tool === "zigzag") {
    const amp = 16;
    const step = 34;
    const n = Math.max(2, Math.round(len / step));
    let d = `M ${a.x} ${a.y}`;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const side = i % 2 === 0 ? -1 : 1;
      const isLast = i === n;
      const off = isLast ? 0 : side * amp;
      d += ` L ${a.x + dx * t + nx * off} ${a.y + dy * t + ny * off}`;
    }
    return d;
  }

  if (s.tool === "curve") {
    const bow = Math.min(len * 0.35, 160);
    const cx = a.x + dx / 2 + nx * bow;
    const cy = a.y + dy / 2 + ny * bow;
    return `M ${a.x} ${a.y} Q ${cx} ${cy} ${b.x} ${b.y}`;
  }

  if (s.tool === "loop") {
    const r = Math.max(24, len / 2);
    const mx = a.x + dx / 2;
    const my = a.y + dy / 2;
    // a full loop drawn back onto the end point, like a curl / turn
    return [
      `M ${a.x} ${a.y}`,
      `C ${a.x + nx * r} ${a.y + ny * r} ${mx + nx * r} ${my + ny * r} ${mx} ${my}`,
      `C ${mx - nx * r} ${my - ny * r} ${b.x - nx * r} ${b.y - ny * r} ${b.x} ${b.y}`,
    ].join(" ");
  }

  return `M ${a.x} ${a.y} L ${b.x} ${b.y}`;
}

const ARROW_TOOLS: Tool[] = ["arrow", "dashed", "zigzag", "curve", "loop", "pen", "penArrow"];

/* ------------------------------------------------------------------ */
/* board                                                               */
/* ------------------------------------------------------------------ */

let seq = 0;
const uid = () => `n${++seq}-${Date.now().toString(36)}`;

export interface BoardDrawing {
  tokens: BoardToken[];
  shapes: BoardShape[];
  orientation?: Orientation;
  view?: PitchView;
  field?: FieldType;

}

export function parseDrawing(json?: string): BoardDrawing | null {
  if (!json) return null;
  try {
    const d = JSON.parse(json) as BoardDrawing;
    return d && Array.isArray(d.tokens) ? d : null;
  } catch {
    return null;
  }
}

export function TacticsBoard({
  initialTokens = [] as BoardToken[],
  drawing: initialDrawing,
  onSave,
  saveLabel = "Save drawing",
  onAutoSave,
  fullscreen: fullscreenProp,
  onFullscreenChange,
  pitchSize,
  onPitchSizeChange,
  svgRefOut,
  defaultPanel = "players",
  defaultOrientation = "portrait",
}: {
  initialTokens?: BoardToken[];
  drawing?: BoardDrawing | null;
  onSave?: (drawing: BoardDrawing) => void;
  saveLabel?: string;
  /** Called silently (debounced) on every change, so work is never lost. */
  onAutoSave?: (drawing: BoardDrawing) => void;
  /** Optional controlled full-screen state (the board manages its own when omitted). */
  fullscreen?: boolean;
  onFullscreenChange?: (value: boolean) => void;
  /** Optional resizable playing-area box (meters) rendered with drag handles on landscape full pitch. */
  pitchSize?: { lengthM: number; widthM: number };
  onPitchSizeChange?: (next: { lengthM: number; widthM: number }) => void;
  /** Optional ref to expose the live SVG element for PNG/WhatsApp card export. */
  svgRefOut?: React.MutableRefObject<SVGSVGElement | null>;
  /** Initial palette drawer state ("players", "equipment", or null to start collapsed). */
  defaultPanel?: "players" | "equipment" | null;
  /** Default pitch orientation when no saved drawing specifies one. */
  defaultOrientation?: Orientation;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const setSvgNode = useCallback(
    (node: SVGSVGElement | null) => {
      (svgRef as React.MutableRefObject<SVGSVGElement | null>).current = node;
      if (svgRefOut) svgRefOut.current = node;
    },
    [svgRefOut],
  );
  const [orientation, setOrientation] = useState<Orientation>(initialDrawing?.orientation ?? defaultOrientation);
  const [view, setView] = useState<PitchView>(normView(initialDrawing?.view));
  const [field, setField] = useState<FieldType>(normField(initialDrawing?.field));
  const [tool, setTool] = useState<Tool>("select");
  const [tokens, setTokens] = useState<BoardToken[]>(initialDrawing?.tokens ?? initialTokens);
  const [shapes, setShapes] = useState<BoardShape[]>(initialDrawing?.shapes ?? []);
  const [history, setHistory] = useState<Snapshot[]>([]);
  const [panel, setPanel] = useState<"players" | "equipment" | null>(defaultPanel);
  const [pending, setPending] = useState<{ kind: TokenKind; color: string } | null>(null);
  const [drawColor, setDrawColor] = useState(DRAW_COLORS[0]!);
  const [teamColor, setTeamColor] = useState<string>(TEAM_COLORS[0]!.value);
  const [ownFullscreen, setOwnFullscreen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoneSelected, setZoneSelected] = useState(false);
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null);
  const shapeDrag = useRef<{
    id: string;
    mode: "move" | "start" | "end";
    startPt: { x: number; y: number };
    startPoints: { x: number; y: number }[];
  } | null>(null);
  const dragId = useRef<string | null>(null);
  const rotateId = useRef<string | null>(null);
  const boxHandle = useRef<"se" | "e" | "s" | "move" | "rotate" | null>(null);
  const boxDragRef = useRef<{
    startPt: { x: number; y: number };
    startBox: BoxRect;
    tokens: { id: string; x: number; y: number }[];
  } | null>(null);
  const boxRotateRef = useRef<{
    cx: number;
    cy: number;
    startPointerAngle: number;
    startRotation: number;
    tokens: { id: string; x: number; y: number; rotation: number }[];
  } | null>(null);
  const drawing = useRef<BoardShape | null>(null);
  const [, force] = useState(0);

  const fullscreen = fullscreenProp ?? ownFullscreen;
  const setFullscreen = useCallback(
    (value: boolean) => {
      if (fullscreenProp === undefined) setOwnFullscreen(value);
      onFullscreenChange?.(value);
    },
    [fullscreenProp, onFullscreenChange],
  );

  useEffect(() => setMounted(true), []);

  /* lock the page behind the overlay and allow Esc to leave */
  useEffect(() => {
    if (!fullscreen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [fullscreen, setFullscreen]);

  /* silent ongoing capture — nothing is lost while working, in or out of focus mode */
  const autoSaveRef = useRef(onAutoSave);
  autoSaveRef.current = onAutoSave;
  const autoSaveArmed = useRef(false);
  useEffect(() => {
    // Never fire on mount: an empty first capture would overwrite a saved drawing.
    if (!autoSaveArmed.current) {
      autoSaveArmed.current = true;
      return;
    }
    if (!autoSaveRef.current) return;
    // An empty board is not a drawing: never flag a drill as "drawing attached"
    // when nothing has actually been placed or drawn.
    if (!tokens.length && !shapes.length && !initialDrawing) return;
    const id = window.setTimeout(
      () => autoSaveRef.current?.({ tokens, shapes, orientation, view, field }),
      600,
    );
    return () => window.clearTimeout(id);
  }, [tokens, shapes, orientation, view, field]);




  const vb = viewBoxFor(orientation, view);
  const w = vb.w;
  const h = vb.h;


  const push = useCallback(
    () => setHistory((prev) => [...prev.slice(-29), { tokens, shapes }]),
    [tokens, shapes],
  );

  const undo = () => {
    setHistory((prev) => {
      const last = prev[prev.length - 1];
      if (!last) return prev;
      setTokens(last.tokens);
      setShapes(last.shapes);
      return prev.slice(0, -1);
    });
  };

  const toPoint = (e: React.PointerEvent) => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const p = pt.matrixTransform(ctm.inverse());
    return { x: Math.round(p.x), y: Math.round(p.y) };
  };

  const resolvePitchBox = (currentShapes: BoardShape[], size: { lengthM: number; widthM: number }) => {
    const sized = metersToPitchBox(size.lengthM, size.widthM);
    const zone = currentShapes.find((s) => s.id === "playing-area-zone");
    if (zone && zone.points.length >= 2) {
      const a = zone.points[0]!;
      const b = zone.points[zone.points.length - 1]!;
      const x = Math.round(Math.max(22, Math.min(978 - sized.w, Math.min(a.x, b.x))));
      const y = Math.round(Math.max(22, Math.min(658 - sized.h, Math.min(a.y, b.y))));
      return { x, y, w: sized.w, h: sized.h };
    }
    return sized;
  };

  const startBoxMove = (e: React.PointerEvent) => {
    if (!pitchSize || !onPitchSizeChange || pending || tool !== "select") return;
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    setSelectedId(null);
    setSelectedShapeId(null);
    setZoneSelected(true);
    push();
    const startBox = resolvePitchBox(shapes, pitchSize);
    const rotation = shapes.find((s) => s.id === "playing-area-zone")?.rotation ?? 0;
    const captured = tokensInBox(tokens, startBox, rotation).map((t) => ({ id: t.id, x: t.x, y: t.y }));
    boxDragRef.current = { startPt: toPoint(e), startBox, tokens: captured };
    boxHandle.current = "move";
  };

  const setZoneColor = (color: string) => {
    push();
    setShapes((prev) =>
      prev.map((shape) =>
        shape.id === "playing-area-zone" ? { ...shape, color, customColor: true } : shape,
      ),
    );
  };

  const rotateZone = (deltaDeg: number) => {
    if (!pitchSize) return;
    const box = resolvePitchBox(shapes, pitchSize);
    const zone = shapes.find((shape) => shape.id === "playing-area-zone");
    if (!zone) return;
    const rotation = zone.rotation ?? 0;
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    const captured = tokensInBox(tokens, box, rotation).map((token) => ({
      id: token.id,
      x: token.x,
      y: token.y,
      rotation: token.rotation ?? 0,
    }));
    const moved = new Map(captured.map((token) => [token.id, token]));
    push();
    setShapes((prev) =>
      prev.map((shape) =>
        shape.id === "playing-area-zone"
          ? { ...shape, rotation: normDeg(rotation + deltaDeg) }
          : shape,
      ),
    );
    setTokens((prev) =>
      prev.map((token) => {
        const original = moved.get(token.id);
        if (!original) return token;
        const point = rotatePoint(original.x, original.y, cx, cy, deltaDeg);
        return {
          ...token,
          x: Math.round(point.x),
          y: Math.round(point.y),
          rotation: normDeg(original.rotation + deltaDeg),
        };
      }),
    );
  };

  const deleteZone = () => {
    push();
    setShapes((prev) => prev.filter((shape) => shape.id !== "playing-area-zone"));
    setZoneSelected(false);
  };

  const addToken = (kind: TokenKind, color: string, x: number, y: number) => {
    push();
    const isPlayer = kind === "player" || kind === "keeper";
    const newId = uid();
    setTokens((prev) => [
      ...prev,
      {
        id: newId,
        kind,
        color,
        x,
        y,
        // continue from the numbers this team already has on the pitch
        label: isPlayer ? String(nextPlayerNumber(prev, color)) : undefined,
      },
    ]);
    setSelectedId(newId);
    setSelectedShapeId(null);
  };

  const selectedShape = selectedShapeId
    ? shapes.find((shape) => shape.id === selectedShapeId && shape.id !== "playing-area-zone") ?? null
    : null;

  const onShapeDown = (e: React.PointerEvent, id: string, mode: "move" | "start" | "end" = "move") => {
    if (tool === "erase") {
      e.stopPropagation();
      push();
      setShapes((prev) => prev.filter((s) => s.id !== id));
      setSelectedShapeId((cur) => (cur === id ? null : cur));
      return;
    }
    // while a drawing tool or a palette item is active, the tap belongs to the pitch
    if (tool !== "select" || pending) return;
    const shape = shapes.find((s) => s.id === id);
    if (!shape) return;
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    setSelectedId(null);
    setZoneSelected(false);
    setSelectedShapeId(id);
    push();
    shapeDrag.current = { id, mode, startPt: toPoint(e), startPoints: shape.points.map((pt) => ({ ...pt })) };
  };

  const deleteShape = (id: string) => {
    push();
    setShapes((prev) => prev.filter((s) => s.id !== id));
    setSelectedShapeId((cur) => (cur === id ? null : cur));
  };

  const setShapeColor = (id: string, color: string) => {
    push();
    setShapes((prev) => prev.map((s) => (s.id === id ? { ...s, color } : s)));
  };

  const rotateToken = useCallback(
    (id: string, deltaDeg: number) => {
      push();
      setTokens((prev) =>
        prev.map((t) => (t.id === id ? { ...t, rotation: normDeg((t.rotation ?? 0) + deltaDeg) } : t)),
      );
    },
    [push],
  );

  const deleteToken = useCallback(
    (id: string) => {
      push();
      setTokens((prev) => prev.filter((t) => t.id !== id));
      setSelectedId((cur) => (cur === id ? null : cur));
    },
    [push],
  );

  const selectedToken = useMemo(
    () => (selectedId ? tokens.find((t) => t.id === selectedId) ?? null : null),
    [selectedId, tokens],
  );
  const selectedZone = zoneSelected
    ? shapes.find((shape) => shape.id === "playing-area-zone") ?? null
    : null;

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const p = toPoint(e);

    if (pending || (tool !== "select" && tool !== "erase")) setZoneSelected(false);
    if (pending) {
      addToken(pending.kind, pending.color, p.x, p.y);
      return;
    }
    if (tool === "text") {
      const value = window.prompt("Label text");
      if (value) {
        push();
        setTokens((prev) => [...prev, { id: uid(), kind: "label", color: drawColor, x: p.x, y: p.y, label: value }]);
      }
      return;
    }
    if (tool === "select" || tool === "erase") {
      setSelectedId(null);
      setSelectedShapeId(null);
      setZoneSelected(false);
      return;
    }

    setSelectedShapeId(null);
    push();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    drawing.current = { id: uid(), tool, color: drawColor, points: [p, p] };
    force((n) => n + 1);
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (boxHandle.current && pitchSize && onPitchSizeChange) {
      const p = toPoint(e);
      if (boxHandle.current === "rotate" && boxRotateRef.current) {
        const drag = boxRotateRef.current;
        const pointerAngle = (Math.atan2(p.y - drag.cy, p.x - drag.cx) * 180) / Math.PI;
        const step = e.shiftKey ? 15 : 5;
        const delta = Math.round(((pointerAngle - drag.startPointerAngle) / step)) * step;
        const nextRotation = normDeg(drag.startRotation + delta);
        const appliedDelta = nextRotation - drag.startRotation;
        const originals = new Map(drag.tokens.map((token) => [token.id, token]));
        setShapes((prev) =>
          prev.map((shape) =>
            shape.id === "playing-area-zone" ? { ...shape, rotation: nextRotation } : shape,
          ),
        );
        setTokens((prev) =>
          prev.map((token) => {
            const original = originals.get(token.id);
            if (!original) return token;
            const point = rotatePoint(original.x, original.y, drag.cx, drag.cy, appliedDelta);
            return {
              ...token,
              x: Math.round(point.x),
              y: Math.round(point.y),
              rotation: normDeg(original.rotation + appliedDelta),
            };
          }),
        );
        return;
      }
      if (boxHandle.current === "move" && boxDragRef.current) {
        const drag = boxDragRef.current;
        const nx = Math.round(Math.max(22, Math.min(978 - drag.startBox.w, drag.startBox.x + (p.x - drag.startPt.x))));
        const ny = Math.round(Math.max(22, Math.min(658 - drag.startBox.h, drag.startBox.y + (p.y - drag.startPt.y))));
        const dx = nx - drag.startBox.x;
        const dy = ny - drag.startBox.y;
        const movedMap = new Map(drag.tokens.map((t) => [t.id, t]));
        setShapes((prev) =>
          prev.some((s) => s.id === "playing-area-zone")
            ? prev.map((s) =>
                s.id === "playing-area-zone"
                  ? { ...s, points: [{ x: nx, y: ny }, { x: nx + drag.startBox.w, y: ny + drag.startBox.h }] }
                  : s,
              )
            : [
                ...prev,
                {
                  id: "playing-area-zone",
                  tool: "zone",
                  color: "#f8fafc",
                  customColor: false,
                  rotation: 0,
                  points: [{ x: nx, y: ny }, { x: nx + drag.startBox.w, y: ny + drag.startBox.h }],
                },
              ],
        );
        if (movedMap.size > 0) {
          setTokens((prev) =>
            prev.map((t) => {
              const orig = movedMap.get(t.id);
              return orig ? { ...t, x: Math.round(orig.x + dx), y: Math.round(orig.y + dy) } : t;
            }),
          );
        }
        return;
      }
      const cur = resolvePitchBox(shapes, pitchSize);
      const rotation = shapes.find((shape) => shape.id === "playing-area-zone")?.rotation ?? 0;
      const localPoint = rotatePoint(
        p.x,
        p.y,
        cur.x + cur.w / 2,
        cur.y + cur.h / 2,
        -rotation,
      );
      const nextW = boxHandle.current === "s" ? cur.w : Math.max(75, Math.min(978 - cur.x, localPoint.x - cur.x));
      const nextH = boxHandle.current === "e" ? cur.h : Math.max(75, Math.min(658 - cur.y, localPoint.y - cur.y));
      const next = pitchBoxToMeters({ x: cur.x, y: cur.y, w: nextW, h: nextH });
      if (next.lengthM !== pitchSize.lengthM || next.widthM !== pitchSize.widthM) {
        const nb = metersToPitchBox(next.lengthM, next.widthM);
        const rx = Math.round(Math.max(22, Math.min(978 - nb.w, cur.x)));
        const ry = Math.round(Math.max(22, Math.min(658 - nb.h, cur.y)));
        setShapes((prev) =>
          prev.some((s) => s.id === "playing-area-zone")
            ? prev.map((s) =>
                s.id === "playing-area-zone"
                  ? { ...s, points: [{ x: rx, y: ry }, { x: rx + nb.w, y: ry + nb.h }] }
                  : s,
              )
            : [
                ...prev,
                {
                  id: "playing-area-zone",
                  tool: "zone",
                  color: "#f8fafc",
                  customColor: false,
                  rotation: 0,
                  points: [{ x: rx, y: ry }, { x: rx + nb.w, y: ry + nb.h }],
                },
              ],
        );
        onPitchSizeChange(next);
      }
      return;
    }
    if (rotateId.current) {
      const p = toPoint(e);
      const targetId = rotateId.current;
      setTokens((prev) =>
        prev.map((t) => {
          if (t.id !== targetId) return t;
          const rawDeg = (Math.atan2(p.y - t.y, p.x - t.x) * 180) / Math.PI + 90;
          const step = e.shiftKey ? 15 : 5;
          const snapped = normDeg(Math.round(rawDeg / step) * step);
          return { ...t, rotation: snapped };
        }),
      );
      return;
    }
    if (shapeDrag.current) {
      const p = toPoint(e);
      const drag = shapeDrag.current;
      const dx = p.x - drag.startPt.x;
      const dy = p.y - drag.startPt.y;
      setShapes((prev) =>
        prev.map((s) => {
          if (s.id !== drag.id) return s;
          if (drag.mode === "move") {
            return { ...s, points: drag.startPoints.map((pt) => ({ x: pt.x + dx, y: pt.y + dy })) };
          }
          const points = drag.startPoints.map((pt) => ({ ...pt }));
          points[drag.mode === "start" ? 0 : points.length - 1] = p;
          return { ...s, points };
        }),
      );
      return;
    }
    if (dragId.current) {
      const p = toPoint(e);
      setTokens((prev) => prev.map((t) => (t.id === dragId.current ? { ...t, x: p.x, y: p.y } : t)));
      return;
    }
    if (!drawing.current) return;
    const p = toPoint(e);
    const d = drawing.current;
    if (d.tool === "pen" || d.tool === "penArrow") d.points.push(p);
    else d.points[1] = p;
    force((n) => n + 1);
  };

  const endInteraction = () => {
    if (drawing.current) {
      const d = drawing.current;
      const a = d.points[0]!;
      const b = d.points[d.points.length - 1]!;
      if (Math.hypot(b.x - a.x, b.y - a.y) > 8) setShapes((prev) => [...prev, d]);
      drawing.current = null;
      force((n) => n + 1);
    }
    dragId.current = null;
    shapeDrag.current = null;
    rotateId.current = null;
    boxHandle.current = null;
    boxDragRef.current = null;
    boxRotateRef.current = null;
  };

  const onTokenDown = (e: React.PointerEvent, id: string) => {
    e.stopPropagation();
    setZoneSelected(false);
    setSelectedShapeId(null);
    if (tool === "erase") {
      push();
      setTokens((prev) => prev.filter((t) => t.id !== id));
      setSelectedId((cur) => (cur === id ? null : cur));
      return;
    }
    // any existing item can always be dragged, whatever tool or palette item is active
    setSelectedId(id);
    push();
    dragId.current = id;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };

  const eraseShape = (e: React.PointerEvent, id: string) => {
    if (tool !== "erase") return;
    e.stopPropagation();
    push();
    setShapes((prev) => prev.filter((s) => s.id !== id));
  };

  /* Delete / Backspace removes whatever is selected */
  useEffect(() => {
    if (!selectedId && !selectedShapeId && !zoneSelected) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))) return;
      e.preventDefault();
      if (selectedShapeId) deleteShape(selectedShapeId);
      else if (selectedId) deleteToken(selectedId);
      else if (zoneSelected) deleteZone();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const clearAll = () => {
    push();
    setTokens([]);
    setShapes([]);
    setSelectedId(null);
    setSelectedShapeId(null);
    setZoneSelected(false);
  };

  const exportPng = async () => {
    const svg = svgRef.current;
    if (!svg) return;
    const styles = getComputedStyle(document.documentElement);
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.querySelectorAll('[data-export-ignore="true"]').forEach((el) => el.remove());
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.innerHTML = clone.innerHTML
      .replaceAll("var(--color-pitch-line)", styles.getPropertyValue("--pitch-line").trim() || "#e8f5ec")
      .replaceAll("var(--color-pitch)", styles.getPropertyValue("--pitch").trim() || "#2f6b46");
    const svgText = new XMLSerializer().serializeToString(clone);
    const img = new window.Image();
    img.src = `data:image/svg+xml;base64,${window.btoa(unescape(encodeURIComponent(svgText)))}`;
    await new Promise((res) => (img.onload = res));
    const canvas = document.createElement("canvas");
    canvas.width = w * 1.5;
    canvas.height = h * 1.5;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = "t4p-session-board.png";
    a.click();
  };

  const paletteItems = panel === "players" ? PLAYER_ITEMS : panel === "equipment" ? EQUIPMENT_ITEMS : [];
  const liveShapes = useMemo(
    () => (drawing.current ? [...shapes, drawing.current] : shapes),
    [shapes, drawing.current?.points.length, drawing.current?.id],
  );

  const board = (
    <div
      className={cn(
        "panel overflow-hidden",
        fullscreen && "flex h-full min-h-0 flex-col rounded-none border-0 shadow-none",
      )}
    >
      {/* toolbar */}
      <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-border bg-surface-2 p-2">
        <ToolButton
          active={fullscreen}
          label={fullscreen ? "Exit full screen (Esc)" : "Full-screen board"}
          onClick={() => setFullscreen(!fullscreen)}
        >
          {fullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
        </ToolButton>
        <span className="mx-1 h-6 w-px bg-border" />

        <ToolButton
          active={panel === "players"}
          label="Players"
          onClick={() => {
            setPanel(panel === "players" ? null : "players");
            setPending(null);
          }}
        >
          <Users className="size-4" />
        </ToolButton>
        <ToolButton
          active={panel === "equipment"}
          label="Equipment"
          onClick={() => {
            setPanel(panel === "equipment" ? null : "equipment");
            setPending(null);
          }}
        >
          <Shapes className="size-4" />
        </ToolButton>

        <span className="mx-1 h-6 w-px bg-border" />

        {TOOLS.map((t) => (
          <ToolButton
            key={t.id + t.label}
            active={tool === t.id && !pending}
            label={t.label}
            onClick={() => {
              // tapping an active tool releases it, so the page can scroll again
              setTool(tool === t.id && !pending ? "select" : t.id);
              setPending(null);
            }}
          >
            <t.icon className={cn("size-4", t.id === "dashed" && "opacity-60")} />
          </ToolButton>
        ))}

        <span className="mx-1 h-6 w-px bg-border" />

        <ToolButton label="Undo" onClick={undo}>
          <Undo2 className="size-4" />
        </ToolButton>
        <ToolButton label="Clear board" onClick={clearAll}>
          <Trash2 className="size-4" />
        </ToolButton>
        <ToolButton label="Rotate pitch" onClick={() => setOrientation((o) => (o === "portrait" ? "landscape" : "portrait"))}>
          <RotateCcw className="size-4" />
        </ToolButton>
        <ToolButton label="Export PNG" onClick={exportPng}>
          <Download className="size-4" />
        </ToolButton>
        {onSave ? (
          <button
            type="button"
            onClick={() => onSave({ tokens, shapes, orientation, view, field })}
            className="ml-1 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
          >
            {saveLabel}
          </button>
        ) : null}

        <span className="ml-auto flex items-center gap-1">
          {DRAW_COLORS.map((c) => (
            <button
              key={c}
              title={`Draw colour ${c}`}
              onClick={() => setDrawColor(c)}
              style={{ background: c }}
              className={cn(
                "size-6 rounded-full border-2",
                drawColor === c ? "border-primary" : "border-border",
              )}
            />
          ))}
        </span>
      </div>

      {/* pitch setup */}
      <div className="grid gap-2 border-b border-border px-3 py-2 sm:grid-cols-3">
        <label className="field">
          <span className="field-label">Field type</span>
          <select className="control" value={field} onChange={(e) => setField(e.target.value as FieldType)}>
            {FIELDS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Pitch area</span>
          <select className="control" value={view} onChange={(e) => setView(e.target.value as PitchView)}>
            {VIEWS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Orientation</span>
          <select
            className="control"
            value={orientation}
            onChange={(e) => setOrientation(e.target.value as Orientation)}
          >
            <option value="portrait">Portrait (vertical)</option>
            <option value="landscape">Landscape (horizontal)</option>
          </select>
        </label>
      </div>

      {/* status line */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2 text-xs text-muted-foreground">
        {selectedZone && pitchSize ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-foreground">
              Drill area · {pitchSize.lengthM} × {pitchSize.widthM} m · {normDeg(selectedZone.rotation ?? 0)}°
            </span>
            <span className="ml-1 flex items-center gap-1" aria-label="Drill area line colour">
              {DRAW_COLORS.slice(0, 4).map((color) => (
                <button
                  key={color}
                  type="button"
                  title={`Drill area line colour ${color}`}
                  aria-label={`Drill area line colour ${color}`}
                  aria-pressed={selectedZone.color === color}
                  onClick={() => setZoneColor(color)}
                  style={{ background: color }}
                  className={cn(
                    "size-5 rounded-full border-2",
                    selectedZone.color === color ? "border-primary" : "border-border",
                  )}
                />
              ))}
            </span>
            <button
              type="button"
              onClick={() => rotateZone(-90)}
              className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-foreground hover:bg-muted"
              title="Rotate drill area 90° left"
            >
              <RotateCcw className="size-3" /> -90°
            </button>
            <button
              type="button"
              onClick={() => rotateZone(90)}
              className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-foreground hover:bg-muted"
              title="Rotate drill area 90° right"
            >
              <RotateCw className="size-3" /> +90°
            </button>
            <button
              type="button"
              onClick={deleteZone}
              className="inline-flex items-center gap-1 rounded border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive hover:bg-destructive/20"
              title="Remove the drill area outline; players and equipment stay"
            >
              <Trash2 className="size-3" /> Delete area
            </button>
          </div>
        ) : selectedShape ? (
          <div className="flex flex-wrap items-center gap-1.5" data-testid="shape-controls">
            <span className="font-semibold text-foreground">
              {TOOLS.find((t) => t.id === selectedShape.tool)?.label ?? "Drawing"}
            </span>
            <span className="ml-1 flex items-center gap-1" aria-label="Drawing colour">
              {DRAW_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  title={`Drawing colour ${color}`}
                  aria-label={`Drawing colour ${color}`}
                  aria-pressed={selectedShape.color === color}
                  onClick={() => setShapeColor(selectedShape.id, color)}
                  style={{ background: color }}
                  className={cn(
                    "size-5 rounded-full border-2",
                    selectedShape.color === color ? "border-primary" : "border-border",
                  )}
                />
              ))}
            </span>
            <button
              type="button"
              onClick={() => deleteShape(selectedShape.id)}
              className="inline-flex items-center gap-1 rounded border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive hover:bg-destructive/20"
              title="Remove selected drawing"
            >
              <Trash2 className="size-3" /> Delete drawing
            </button>
            <span>Drag it to move · drag the yellow dots to reshape</span>
          </div>
        ) : selectedToken ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-foreground">
              {TOKEN_LABELS[selectedToken.kind]}
              {ROTATABLE_KINDS.has(selectedToken.kind) ? ` · ${normDeg(selectedToken.rotation ?? 0)}°` : ""}
            </span>
            {ROTATABLE_KINDS.has(selectedToken.kind) ? (
              <>
                <button
                  type="button"
                  onClick={() => rotateToken(selectedToken.id, -90)}
                  className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-foreground hover:bg-muted"
                  title="Rotate 90° left"
                >
                  <RotateCcw className="size-3" /> -90°
                </button>
                <button
                  type="button"
                  onClick={() => rotateToken(selectedToken.id, 90)}
                  className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-foreground hover:bg-muted"
                  title="Rotate 90° right"
                >
                  <RotateCw className="size-3" /> +90°
                </button>
                <button
                  type="button"
                  onClick={() => rotateToken(selectedToken.id, 180)}
                  className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-foreground hover:bg-muted"
                  title="Flip 180°"
                >
                  Flip
                </button>
              </>
            ) : null}
            <button
              type="button"
              onClick={() => deleteToken(selectedToken.id)}
              className="inline-flex items-center gap-1 rounded border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive hover:bg-destructive/20"
              title="Remove selected item"
            >
              <Trash2 className="size-3" /> Delete
            </button>
          </div>
        ) : (
          <span>
            {pending
              ? `Tap the pitch to place: ${TOKEN_LABELS[pending.kind]}`
              : tool === "select"
                ? "Tap any player, item, line or drawing to move, edit or delete it; tap outside to finish"
                : tool === "erase"
                  ? "Tap an item or a drawing to remove it"
                  : "Drawing mode: drag on the pitch. Tap the active tool again to release it and scroll."}
          </span>
        )}
        <span className="tabular-nums">
          {tokens.filter((t) => t.kind === "player" || t.kind === "keeper").length} players · {tokens.length} items ·{" "}
          {shapes.length} drawings
        </span>
      </div>


      <div
        className={cn(
          panel
            ? "grid grid-cols-[minmax(0,1fr)] gap-3 p-3 lg:grid-cols-[170px_minmax(0,1fr)]"
            : "grid grid-cols-[minmax(0,1fr)] p-3",
          fullscreen && "min-h-0 flex-1 overflow-auto",
        )}
      >
        {/* palette */}
        {panel && (
          <div className="min-w-0 rounded-md border border-border bg-surface-2 p-2">

            <p className="eyebrow mb-2">{panel === "players" ? "Players & ball" : "Equipment"}</p>
            {panel === "players" && (
              <div className="mb-2 flex flex-wrap gap-1">
                {TEAM_COLORS.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setTeamColor(c.value)}
                    title={c.label}
                    style={{ background: c.value }}
                    className={cn("size-6 rounded-full border-2", teamColor === c.value ? "border-primary" : "border-border")}
                  />
                ))}
              </div>
            )}
            <div className="flex gap-1.5 overflow-x-auto pb-1 lg:grid lg:grid-cols-2 lg:overflow-visible lg:pb-0">
              {paletteItems.map((item, i) => {
                const color = panel === "players" && item.kind !== "ball" ? (i === 0 ? teamColor : item.color!) : item.color!;
                const active = pending?.kind === item.kind && pending.color === color;
                const iconBox = item.kind === "goal" ? "-54 -28 108 56" : "-32 -28 64 56";
                return (
                  <button
                    key={item.label}
                    title={item.label}
                    onClick={() => {
                      setPending(active ? null : { kind: item.kind, color });
                      setTool("select");
                    }}
                    className={cn(
                      "flex min-w-[68px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-md border bg-pitch/40 px-1 py-1.5 lg:min-w-0",
                      active ? "border-primary ring-1 ring-primary" : "border-border",
                    )}
                  >
                    <svg viewBox={iconBox} className="h-8 w-full max-w-[54px]">
                      <TokenShape token={{ id: item.label, kind: item.kind, x: 0, y: 0, color, label: "" }} />
                    </svg>
                    <span className="max-w-full truncate text-[10px] font-medium leading-tight text-foreground">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[0.65rem] leading-snug text-muted-foreground">
              Select an item, then tap the pitch. Numbers continue from the players of that colour already on the pitch. Anything already on the pitch can be dragged at any time — no need to switch tool.
            </p>
          </div>
        )}

        {/* pitch — the box always matches the chosen view's aspect ratio, so
            there is never empty space beside or below the playing surface. */}
        <div className={cn("relative flex min-w-0 justify-center", fullscreen && "h-full min-h-0 items-center")}>
          <div
            className="relative overflow-hidden rounded-md border border-border bg-pitch"
            style={
              fullscreen
                ? { aspectRatio: `${w} / ${h}`, height: "100%", maxWidth: "100%", width: "auto" }
                : { aspectRatio: `${w} / ${h}`, width: `min(100%, calc(70vh * ${w / h}))` }
            }
          >
          <svg
            ref={setSvgNode}
            viewBox={`${vb.x} ${vb.y} ${w} ${h}`}
            preserveAspectRatio="none"
            className="block h-full w-full select-none"

            style={{
              // Drawing tools need the gesture; otherwise let the page scroll
              // vertically even when the finger starts on the pitch.
              touchAction:
                tool === "select" || tool === "erase" || tool === "text" || pending ? "pan-y" : "none",
            }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endInteraction}
            onPointerLeave={endInteraction}
          >
            <defs>
              <marker id="t4p-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke" />
              </marker>
              <pattern id="t4p-stripes" width={DIMS[orientation].w / 8} height={DIMS[orientation].h} patternUnits="userSpaceOnUse">
                <rect width={DIMS[orientation].w / 16} height={DIMS[orientation].h} fill="#ffffff" opacity="0.045" />
              </pattern>
              <clipPath id="t4p-pitch-clip">
                {/* markings never spill past the touchline of the visible area */}
                <rect x={vb.x + 26} y={vb.y + 26} width={vb.w - 52} height={vb.h - 52} />
              </clipPath>

            </defs>

            <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill="var(--color-pitch)" />
            <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill="url(#t4p-stripes)" pointerEvents="none" />
            <PitchMarkings orientation={orientation} field={field} vb={vb} />



            {liveShapes
              .filter((s) => s.tool !== "zone" && s.tool !== "circle")
              .map((s) => {
                const d = shapePath(s);
                const isSelected = s.id === selectedShapeId && tool === "select";
                const canPick = (tool === "select" && !pending) || tool === "erase";
                return (
                  <g key={s.id} data-board-shape={s.tool} data-selected={String(isSelected)}>
                    {isSelected ? (
                      <path
                        data-export-ignore="true"
                        d={d}
                        fill="none"
                        stroke="#facc15"
                        strokeOpacity={0.55}
                        strokeWidth={13}
                        strokeLinecap="round"
                        pointerEvents="none"
                      />
                    ) : null}
                    <path
                      d={d}
                      fill="none"
                      stroke={s.color}
                      strokeWidth={5}
                      strokeLinecap="round"
                      strokeDasharray={s.tool === "dashed" ? "16 12" : undefined}
                      markerEnd={ARROW_TOOLS.includes(s.tool) ? "url(#t4p-arrow)" : undefined}
                      pointerEvents="none"
                    />
                    {/* wide invisible stroke so a thin line is easy to tap */}
                    <path
                      data-export-ignore="true"
                      data-shape-hit={s.id}
                      d={d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={22}
                      strokeLinecap="round"
                      pointerEvents={canPick ? "stroke" : "none"}
                      onPointerDown={(e) => onShapeDown(e, s.id)}
                      style={{
                        cursor: tool === "erase" ? "pointer" : "move",
                        touchAction: canPick ? "none" : undefined,
                      }}
                    />
                  </g>
                );
              })}
            {liveShapes
              .filter((s) => s.tool === "zone" || s.tool === "circle")
              .map((s) => {
                const a = s.points[0]!;
                const b = s.points[s.points.length - 1]!;
                const isPlayingArea = s.id === "playing-area-zone";
                const isSelected = isPlayingArea && zoneSelected;
                const isPicked = !isPlayingArea && s.id === selectedShapeId && tool === "select";
                const canPick = !isPlayingArea && ((tool === "select" && !pending) || tool === "erase");
                const rotation = isPlayingArea ? s.rotation ?? 0 : 0;
                const cx = (a.x + b.x) / 2;
                const cy = (a.y + b.y) / 2;
                const lineColor = isPlayingArea && !s.customColor && !isSelected ? "#f8fafc" : s.color;
                const canMoveZone =
                  isPlayingArea &&
                  tool === "select" &&
                  !pending &&
                  Boolean(pitchSize && onPitchSizeChange && orientation === "landscape" && view === "full");
                return s.tool === "zone" ? (
                  <rect
                    key={s.id}
                    data-playing-area={isPlayingArea ? "true" : undefined}
                    data-selected={isPlayingArea ? String(isSelected) : undefined}
                    x={Math.min(a.x, b.x)}
                    y={Math.min(a.y, b.y)}
                    width={Math.abs(b.x - a.x)}
                    height={Math.abs(b.y - a.y)}
                    transform={rotation ? `rotate(${rotation} ${cx} ${cy})` : undefined}
                    fill={isPlayingArea && !isSelected ? "transparent" : lineColor}
                    fillOpacity={isPlayingArea ? (isSelected ? 0.08 : 0) : 0.14}
                    stroke={isPicked ? "#facc15" : lineColor}
                    strokeWidth={isPicked ? 6 : 4}
                    strokeDasharray={isPlayingArea && !isSelected ? undefined : "14 10"}
                    data-board-shape={isPlayingArea ? undefined : "zone"}
                    data-shape-hit={isPlayingArea ? undefined : s.id}
                    pointerEvents={isPlayingArea || canPick ? undefined : "none"}
                    style={canMoveZone || canPick ? { cursor: "move", touchAction: "none" } : undefined}
                    onPointerDown={(e) =>
                      isPlayingArea
                        ? canMoveZone
                          ? startBoxMove(e)
                          : eraseShape(e, s.id)
                        : onShapeDown(e, s.id)
                    }
                  />
                ) : (
                  <ellipse
                    key={s.id}
                    cx={(a.x + b.x) / 2}
                    cy={(a.y + b.y) / 2}
                    rx={Math.abs(b.x - a.x) / 2}
                    ry={Math.abs(b.y - a.y) / 2}
                    fill={s.color}
                    fillOpacity={0.12}
                    stroke={isPicked ? "#facc15" : s.color}
                    strokeWidth={isPicked ? 6 : 4}
                    data-board-shape="circle"
                    data-shape-hit={s.id}
                    pointerEvents={canPick ? undefined : "none"}
                    style={canPick ? { cursor: "move", touchAction: "none" } : undefined}
                    onPointerDown={(e) => onShapeDown(e, s.id)}
                  />
                );
              })}

            {tokens.map((t) => {
              const isSelected = t.id === selectedId && tool !== "erase";
              const canRotate = ROTATABLE_KINDS.has(t.kind);
              const ringR =
                t.kind === "goal" ? 52 : t.kind === "minigoal" || t.kind === "gate" ? 33 : t.kind === "ladder" ? 31 : 26;
              const handleY = t.kind === "goal" ? -34 : t.kind === "ladder" ? -42 : -36;
              return (
                <g
                  key={t.id}
                  transform={`translate(${t.x} ${t.y}) rotate(${t.rotation ?? 0})`}
                  onPointerDown={(e) => onTokenDown(e, t.id)}
                  style={{ cursor: tool === "erase" ? "pointer" : "grab", touchAction: "none" }}
                >
                  <TokenShape token={t} />
                  {isSelected ? (
                    <g data-export-ignore="true">
                      <circle
                        r={ringR}
                        fill="none"
                        stroke="#facc15"
                        strokeWidth={2}
                        strokeDasharray="5 4"
                        pointerEvents="none"
                      />
                      {canRotate ? (
                        <g
                          role="button"
                          aria-label={`Rotate ${TOKEN_LABELS[t.kind]}`}
                          style={{ cursor: "grab", touchAction: "none" }}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            push();
                            rotateId.current = t.id;
                            (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                          }}
                        >
                          <line
                            x1={0}
                            y1={-ringR + 12}
                            x2={0}
                            y2={handleY}
                            stroke="#facc15"
                            strokeWidth={2}
                            pointerEvents="none"
                          />
                          <circle
                            cx={0}
                            cy={handleY}
                            r={11}
                            fill="#facc15"
                            stroke="#0b1a14"
                            strokeWidth={2.2}
                          />
                          <path
                            d={`M -4 ${handleY - 1} A 4.5 4.5 0 1 1 3 ${handleY + 3}`}
                            fill="none"
                            stroke="#0b1a14"
                            strokeWidth={1.8}
                            strokeLinecap="round"
                            pointerEvents="none"
                          />
                        </g>
                      ) : null}
                    </g>
                  ) : null}
                </g>
              );
            })}

            {selectedShape && tool === "select" && selectedShape.tool !== "pen" && selectedShape.tool !== "penArrow"
              ? (["start", "end"] as const).map((end) => {
                  const pt =
                    end === "start"
                      ? selectedShape.points[0]!
                      : selectedShape.points[selectedShape.points.length - 1]!;
                  return (
                    <circle
                      key={end}
                      data-export-ignore="true"
                      data-shape-handle={end}
                      cx={pt.x}
                      cy={pt.y}
                      r={10}
                      fill="#facc15"
                      stroke="#0b1a14"
                      strokeWidth={2.2}
                      style={{ cursor: "crosshair", touchAction: "none" }}
                      onPointerDown={(e) => onShapeDown(e, selectedShape.id, end)}
                    />
                  );
                })
              : null}

            {pitchSize &&
            onPitchSizeChange &&
            orientation === "landscape" &&
            view === "full" &&
            shapes.some((shape) => shape.id === "playing-area-zone")
              ? (() => {
                  const bx = resolvePitchBox(shapes, pitchSize);
                  const zone = shapes.find((shape) => shape.id === "playing-area-zone")!;
                  const rotation = zone.rotation ?? 0;
                  const cx = bx.x + bx.w / 2;
                  const cy = bx.y + bx.h / 2;
                  const lineColor = !zone.customColor && !zoneSelected ? "#f8fafc" : zone.color;
                  const lengthLabel = rotatePoint(cx, bx.y - 14, cx, cy, rotation);
                  const widthLabel = rotatePoint(bx.x + bx.w + 34, cy, cx, cy, rotation);
                  return (
                    <g>
                      <rect
                        data-playing-area-hit="true"
                        x={bx.x}
                        y={bx.y}
                        width={bx.w}
                        height={bx.h}
                        transform={rotation ? `rotate(${rotation} ${cx} ${cy})` : undefined}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={14}
                        pointerEvents={pending || tool !== "select" ? "none" : "stroke"}
                        style={{ cursor: "move", touchAction: "none" }}
                        onPointerDown={startBoxMove}
                      />
                      <text
                        x={Math.max(36, Math.min(964, lengthLabel.x))}
                        y={Math.max(24, Math.min(656, lengthLabel.y))}
                        textAnchor="middle"
                        fill={lineColor}
                        stroke="#0b1a14"
                        strokeWidth={3}
                        paintOrder="stroke"
                        fontSize="18"
                        fontWeight="700"
                        pointerEvents="none"
                      >
                        {pitchSize.lengthM} m
                      </text>
                      <text
                        x={Math.max(36, Math.min(964, widthLabel.x))}
                        y={Math.max(24, Math.min(656, widthLabel.y))}
                        textAnchor="middle"
                        fill={lineColor}
                        stroke="#0b1a14"
                        strokeWidth={3}
                        paintOrder="stroke"
                        fontSize="18"
                        fontWeight="700"
                        pointerEvents="none"
                      >
                        {pitchSize.widthM} m
                      </text>
                      {zoneSelected ? (
                        <g
                          data-export-ignore="true"
                          transform={rotation ? `rotate(${rotation} ${cx} ${cy})` : undefined}
                        >
                      <g
                        role="button"
                        aria-label="Move drill zone"
                        style={{ cursor: "move", touchAction: "none" }}
                        onPointerDown={startBoxMove}
                      >
                        <circle
                          cx={bx.x}
                          cy={bx.y}
                          r={14}
                          fill="#facc15"
                          stroke="#0b1a14"
                          strokeWidth={3}
                        />
                        <path
                          d={`M ${bx.x - 6} ${bx.y} H ${bx.x + 6} M ${bx.x} ${bx.y - 6} V ${bx.y + 6}`}
                          stroke="#0b1a14"
                          strokeWidth={2.4}
                          strokeLinecap="round"
                          pointerEvents="none"
                        />
                      </g>
                      <circle
                        cx={bx.x + bx.w}
                        cy={bx.y + bx.h}
                        r={14}
                        fill="#facc15"
                        stroke="#0b1a14"
                        strokeWidth={3}
                        aria-label="Resize length and width"
                        style={{ cursor: "nwse-resize", touchAction: "none" }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          e.currentTarget.setPointerCapture(e.pointerId);
                          push();
                          boxHandle.current = "se";
                        }}
                      />
                      <rect
                        x={bx.x + bx.w - 8}
                        y={bx.y + bx.h / 2 - 18}
                        width={16}
                        height={36}
                        rx={4}
                        fill="#facc15"
                        stroke="#0b1a14"
                        strokeWidth={2}
                        aria-label="Resize length"
                        style={{ cursor: "ew-resize", touchAction: "none" }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          e.currentTarget.setPointerCapture(e.pointerId);
                          push();
                          boxHandle.current = "e";
                        }}
                      />
                      <rect
                        x={bx.x + bx.w / 2 - 18}
                        y={bx.y + bx.h - 8}
                        width={36}
                        height={16}
                        rx={4}
                        fill="#facc15"
                        stroke="#0b1a14"
                        strokeWidth={2}
                        aria-label="Resize width"
                        style={{ cursor: "ns-resize", touchAction: "none" }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          e.currentTarget.setPointerCapture(e.pointerId);
                          push();
                          boxHandle.current = "s";
                        }}
                      />
                      <g
                        role="button"
                        aria-label="Rotate drill area"
                        style={{ cursor: "grab", touchAction: "none" }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          e.currentTarget.setPointerCapture(e.pointerId);
                          const point = toPoint(e);
                          push();
                          boxRotateRef.current = {
                            cx,
                            cy,
                            startPointerAngle: (Math.atan2(point.y - cy, point.x - cx) * 180) / Math.PI,
                            startRotation: rotation,
                            tokens: tokensInBox(tokens, bx, rotation).map((token) => ({
                              id: token.id,
                              x: token.x,
                              y: token.y,
                              rotation: token.rotation ?? 0,
                            })),
                          };
                          boxHandle.current = "rotate";
                        }}
                      >
                        <line
                          x1={cx}
                          y1={bx.y}
                          x2={cx}
                          y2={bx.y - 44}
                          stroke="#facc15"
                          strokeWidth={2}
                          pointerEvents="none"
                        />
                        <circle
                          cx={cx}
                          cy={bx.y - 48}
                          r={12}
                          fill="#facc15"
                          stroke="#0b1a14"
                          strokeWidth={2.2}
                        />
                        <path
                          d={`M ${cx - 4} ${bx.y - 49} A 4.5 4.5 0 1 1 ${cx + 3} ${bx.y - 45}`}
                          fill="none"
                          stroke="#0b1a14"
                          strokeWidth={1.8}
                          strokeLinecap="round"
                          pointerEvents="none"
                        />
                      </g>
                        </g>
                      ) : null}
                    </g>
                  );
                })()
              : null}
          </svg>
          </div>
        </div>

      </div>
    </div>
  );

  if (fullscreen && mounted) {
    return createPortal(
      <div className="fixed inset-0 z-[100] flex flex-col bg-background">{board}</div>,
      document.body,
    );
  }

  return board;
}


function ToolButton({
  children,
  label,
  active,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      title={label}
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex size-9 items-center justify-center rounded-md border text-muted-foreground transition-colors",
        active ? "border-primary bg-primary/15 text-primary" : "border-border hover:border-primary hover:text-primary",
      )}
    >
      {children}
    </button>
  );
}
