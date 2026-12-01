import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { BookmarkPlus, Link2, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/app-shell";
import { SectionTitle } from "@/components/perf-ui";
import { parseDrawing, TacticsBoard } from "@/components/tactics-board";
import { PitchPresetDesigner } from "@/components/pitch-preset-designer";
import { cn } from "@/lib/utils";
import {
  estimatePitchLoad,
  type PitchLoadInput,
} from "@/lib/pitch-load";
import { DRILL_PURPOSES, saveBlockTemplate } from "@/data/presets";
import { LIBRARY_CATEGORIES } from "@/data/library-categories";
import {
  sessionCalendar,
  sessionStatus,
  updateSession,
  useDataVersion,
  type SessionPlanItem,
} from "@/data/performance";

export const Route = createFileRoute("/_authenticated/board")({
  head: () => ({
    meta: [
      { title: "Tactics Board & Session Designer — T4P" },
      {
        name: "description",
        content:
          "Interactive football tactics board: place players, cones, goals and equipment, draw runs, passes and zones, then save the drill to your library or attach it to a training session.",
      },
      { property: "og:title", content: "Tactics Board & Session Designer — T4P" },
      {
        property: "og:description",
        content: "Coach-style tactic board with clickable tool palettes, drag-and-drop tokens and session association.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: BoardPage,
});

function BoardPage() {
  useDataVersion();
  const sessions = useMemo(() => [...sessionCalendar].sort((a, b) => b.date.localeCompare(a.date)), []);

  /* the drill itself */
  const [name, setName] = useState("");
  const [purpose, setPurpose] = useState<string>(DRILL_PURPOSES[0] ?? "Technical / tactical");
  const [category, setCategory] = useState<string>("TECHNICAL / TACTICAL");
  const [minutes, setMinutes] = useState(15);
  const [tags, setTags] = useState("");
  const [description, setDescription] = useState("");
  const [drawingJson, setDrawingJson] = useState<string>("");
  const [boardRevision, setBoardRevision] = useState(0);
  const boardSvgRef = useRef<SVGSVGElement | null>(null);
  const [pitchInput, setPitchInput] = useState<PitchLoadInput>({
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
  const pitchEstimate = useMemo(() => estimatePitchLoad(pitchInput), [pitchInput]);

  /* where it goes */
  const [sessionId, setSessionId] = useState<string>(sessions[0]?.id ?? "");
  const [itemIndex, setItemIndex] = useState<number>(-1);
  const [blockName, setBlockName] = useState<string>("");
  const [saved, setSaved] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"presets" | "details">("presets");

  const session = sessionCalendar.find((s) => s.id === sessionId);
  const plan: SessionPlanItem[] = session?.plan ?? [];
  const blocks = session?.blockNames ?? ["BLOCK 1"];
  const current = itemIndex >= 0 ? plan[itemIndex] : undefined;
  const drawing = parseDrawing(drawingJson || current?.drawing);

  const flash = (msg: string) => {
    setSaved(msg);
    window.setTimeout(() => setSaved(null), 2800);
  };

  const asItem = (): SessionPlanItem => ({
    drill: (name.trim() || "Board drill").toUpperCase(),
    purpose,
    durationMin: minutes || 15,
    rpe: 0,
    notes: description,
    pitchLoad: {
      lengthM: pitchInput.lengthM,
      widthM: pitchInput.widthM,
      areaPerPlayer: Math.round(pitchEstimate.areaPerPlayer),
      estHsrM: pitchEstimate.hsrM,
      estSprintM: pitchEstimate.sprintM,
      estDistanceM: pitchEstimate.totalDistanceM,
    },
    ...(drawingJson ? { drawing: drawingJson } : {}),
    ...(tags.trim()
      ? { tags: tags.split(",").map((t) => t.trim()).filter(Boolean) }
      : {}),
  });

  /** Keep the drawing in this page's state so both destinations can use it. */
  const captureDrawing = (d: ReturnType<typeof parseDrawing>) => {
    if (!d) return;
    setDrawingJson(JSON.stringify(d));
    flash("Drawing captured — now save it to your library or attach it to a training");
  };

  const saveToLibrary = () => {
    if (!name.trim()) {
      toast.error("Give the drill a name first");
      return;
    }
    const block = saveBlockTemplate(name.trim(), [asItem()], { category, description });
    if (block) flash(`${name.trim()} saved to your library (${category})`);
  };

  const attachToSession = () => {
    if (!session) {
      toast.error("Create a session on the calendar first");
      return;
    }
    const next: SessionPlanItem[] = [...plan];
    const target = blockName || blocks[0] || "BLOCK 1";
    if (itemIndex >= 0 && next[itemIndex]) {
      next[itemIndex] = {
        ...next[itemIndex]!,
        ...(drawingJson ? { drawing: drawingJson } : {}),
        notes: description || next[itemIndex]!.notes || "",
        ...(name.trim() ? { drill: name.trim().toUpperCase() } : {}),
      };
    } else {
      next.push({ ...asItem(), block: target });
      setItemIndex(next.length - 1);
    }
    updateSession(session.id, { plan: next });
    flash(`Added to ${session.date} · ${session.title}`);
  };

  return (
    <AppShell
      title="Tactics Board"
      subtitle="Draw the drill, describe it, then save it to your library or drop it into a training"
    >
      {/* Side-by-side studio: left tabbed controls, right pinned tactics board */}
      <div className="grid items-start gap-4 md:grid-cols-[310px_minmax(0,1fr)] lg:grid-cols-[340px_minmax(0,1fr)] xl:grid-cols-[370px_minmax(0,1fr)]">
        <aside className="panel overflow-hidden md:max-h-[calc(100vh-7.5rem)] md:overflow-y-auto">
          <div className="grid grid-cols-2 border-b border-border bg-surface-2/60 p-1">
            <button
              type="button"
              onClick={() => setActiveTab("presets")}
              className={cn(
                "inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-semibold transition-colors",
                activeTab === "presets"
                  ? "bg-background text-primary shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <SlidersHorizontal className="size-3.5" />
              <span>Presets &amp; Load</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("details")}
              className={cn(
                "inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-semibold transition-colors",
                activeTab === "details"
                  ? "bg-background text-primary shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <BookmarkPlus className="size-3.5" />
              <span>Details &amp; Save</span>
            </button>
          </div>

          {saved ? (
            <p className="mx-3 mt-3 flex items-center gap-2 rounded-md border border-success/40 bg-success/10 p-2 text-xs text-success">
              <Link2 className="size-3.5 shrink-0" /> <span>{saved}</span>
            </p>
          ) : null}

          {activeTab === "presets" ? (
            <div>
              <PitchPresetDesigner
                layout="sidebar"
                value={pitchInput}
                title={name || "Tactics Board Drill"}
                description={description}
                boardSvgRef={boardSvgRef}
                onChange={(next, _est, nextDrawing) => {
                  setPitchInput(next);
                  setMinutes(next.sets * next.minutesPerSet);
                  setDrawingJson(JSON.stringify(nextDrawing));
                  setBoardRevision((r) => r + 1);
                }}
                onApplyPreset={({ preset }) => {
                  if (!preset) return;
                  setName(preset.name);
                  setPurpose(preset.purpose);
                  setTags(preset.tags.join(", "));
                  setDescription(preset.description);
                  setMinutes(preset.sets * preset.minutesPerSet);
                }}
              />
              <div className="flex items-center justify-between gap-2 border-t border-border bg-surface-2/40 px-3 py-2.5">
                <span className="truncate text-xs text-muted-foreground">
                  {name ? name : "Ready to name & save"}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab("details")}
                  className="shrink-0 rounded-md bg-primary px-2.5 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
                >
                  Details &amp; Save →
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4 p-3">
              <div className="space-y-2.5">
                <p className="eyebrow text-primary">1 · The drill</p>
                <label className="block">
                  <span className="eyebrow">Name</span>
                  <input
                    className="control mt-1"
                    placeholder="e.g. Rondo 5v2 — one touch"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="eyebrow">Purpose</span>
                    <select className="control mt-1" value={purpose} onChange={(e) => setPurpose(e.target.value)}>
                      {DRILL_PURPOSES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="eyebrow">Minutes</span>
                    <input
                      type="number"
                      min={1}
                      className="control mt-1"
                      value={minutes}
                      onChange={(e) => setMinutes(Number(e.target.value))}
                    />
                  </label>
                </div>
                <label className="block">
                  <span className="eyebrow">Tags (comma separated)</span>
                  <input
                    className="control mt-1"
                    placeholder="Rondo, Possession, MD-3"
                    value={tags}
                    onChange={(e) => setTags(e.target.value)}
                  />
                </label>
                <label className="block">
                  <span className="eyebrow">Description</span>
                  <textarea
                    rows={3}
                    className="control mt-1 h-auto py-2"
                    placeholder="Area, players, rules, progressions and coaching points."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </label>
              </div>

              <div className="space-y-2.5 border-t border-border pt-3">
                <p className="eyebrow text-primary">2 · Save to my library</p>
                <label className="block">
                  <span className="eyebrow">Library section</span>
                  <select className="control mt-1" value={category} onChange={(e) => setCategory(e.target.value)}>
                    {LIBRARY_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={saveToLibrary}
                  className="h-9 w-full rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90"
                >
                  Save drill to my library
                </button>
              </div>

              <div className="space-y-2.5 border-t border-border pt-3">
                <p className="eyebrow text-primary">3 · Put it in a training</p>
                <label className="block">
                  <span className="eyebrow">Training session</span>
                  <select
                    className="control mt-1"
                    value={sessionId}
                    onChange={(e) => {
                      setSessionId(e.target.value);
                      setItemIndex(-1);
                      setBlockName("");
                      setDrawingJson("");
                    }}
                  >
                    {sessions.length === 0 ? <option value="">No sessions yet — create one on the calendar</option> : null}
                    {sessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.date} · {s.label} — {s.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="eyebrow">Exercise</span>
                  <select
                    className="control mt-1"
                    value={itemIndex}
                    onChange={(e) => {
                      const idx = Number(e.target.value);
                      setItemIndex(idx);
                      setDrawingJson("");
                      if (idx >= 0) {
                        const it = plan[idx];
                        setDescription(it?.notes ?? "");
                        if (it?.drill) setName(it.drill);
                      }
                    }}
                  >
                    <option value={-1}>New exercise</option>
                    {plan.map((p, i) => (
                      <option key={i} value={i}>
                        {p.block ? `${p.block} · ` : ""}
                        {p.drill}
                        {p.drawing ? " (has drawing)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                {itemIndex < 0 ? (
                  <label className="block">
                    <span className="eyebrow">Block</span>
                    <select className="control mt-1" value={blockName} onChange={(e) => setBlockName(e.target.value)}>
                      {blocks.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <p className="text-[0.68rem] text-muted-foreground">
                  {session
                    ? `${sessionStatus(session)} · ${plan.length} exercise(s) · ${plan.filter((p) => p.drawing).length} with a drawing`
                    : "Create a session on the calendar first."}
                </p>
                <button
                  type="button"
                  onClick={attachToSession}
                  className="h-9 w-full rounded-md border border-border px-4 text-xs font-semibold hover:border-primary hover:text-primary"
                >
                  Add to this training
                </button>
              </div>
            </div>
          )}
        </aside>

        <div className="min-w-0 md:sticky md:top-3">
          <TacticsBoard
            key={`${sessionId}-${itemIndex}-${boardRevision}`}
            drawing={drawing}
            onSave={captureDrawing}
            onAutoSave={(d) => setDrawingJson(JSON.stringify(d))}
            saveLabel="Use this drawing"
            defaultPanel={null}
            defaultOrientation="landscape"
            pitchSize={{ lengthM: pitchInput.lengthM, widthM: pitchInput.widthM }}
            onPitchSizeChange={({ lengthM, widthM }) => {
              setPitchInput((prev) => ({ ...prev, lengthM, widthM }));
            }}
            svgRefOut={boardSvgRef}
          />
        </div>
      </div>

      <section className="mt-6 panel p-4">
        <SectionTitle title="How to use the board" hint="Everything is tap-first, so it works on the touchline" />
        <ul className="grid gap-2 text-sm text-muted-foreground md:grid-cols-2">
          <li>· Pick a preset on the left. Its area uses solid white lines and keeps its metre labels; tap the area to select it, then move, resize, rotate, recolour or delete it. Tap outside to finish editing.</li>
          <li>· Tap <span className="text-foreground">Players</span> or <span className="text-foreground">Equipment</span> to open a palette, pick an item, then tap the pitch to place it.</li>
          <li>· Drag any token at any time to reposition it — no need to switch back to the Move tool.</li>
          <li>· Arrow, dashed arrow, line and freehand draw runs, passes and dribbles in the selected colour.</li>
          <li>· Switch to <span className="text-foreground">Details &amp; Save</span> on the left to save the drill to your library or attach it to a training.</li>
          <li>· Rotate switches between portrait and landscape; export saves the board as a PNG.</li>
        </ul>
      </section>
    </AppShell>
  );
}
