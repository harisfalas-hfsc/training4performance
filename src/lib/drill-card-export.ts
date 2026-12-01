import type { PitchLoadEstimate, PitchLoadInput } from "@/lib/pitch-load";

export interface DrillCardExportOptions {
  title: string;
  subtitle?: string;
  description?: string;
  input: PitchLoadInput;
  estimate: PitchLoadEstimate;
  /** Optional SVG element from the live pitch canvas */
  svgElement?: SVGSVGElement | null;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
      if (lines.length >= maxLines - 1) break;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, maxLines);
}

/**
 * Generates a crisp, mobile & WhatsApp-ready branded T4P PNG drill card.
 */
export async function exportDrillCardPng(opts: DrillCardExportOptions): Promise<void> {
  const W = 1080;
  const H = 1350; // 4:5 portrait ratio — optimal for WhatsApp & mobile clipboards
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Background
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, W, H);

  // Top T4P Header Band
  ctx.fillStyle = "#0052B4";
  ctx.fillRect(0, 0, W, 140);

  ctx.fillStyle = "#ffffff";
  ctx.font = "700 22px system-ui, -apple-system, sans-serif";
  ctx.fillText("T4P · TRAINING 4 PERFORMANCE", 52, 54);

  ctx.font = "800 38px system-ui, -apple-system, sans-serif";
  const cleanTitle = (opts.title || "FOOTBALL DRILL CARD").toUpperCase();
  ctx.fillText(cleanTitle.slice(0, 42), 52, 108);

  // Format badge on top right
  const formatLabel = `${opts.input.teamA}v${opts.input.teamB}${opts.input.floaters > 0 ? ` +${opts.input.floaters}N` : ""}${opts.input.gkA + opts.input.gkB > 0 ? ` +${opts.input.gkA + opts.input.gkB}GK` : ""}`;
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  ctx.beginPath();
  ctx.roundRect(W - 260, 38, 208, 64, 12);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 26px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(formatLabel, W - 156, 80);
  ctx.textAlign = "left";

  // Pitch Diagram Area
  const pitchX = 52;
  const pitchY = 172;
  const pitchW = W - 104;
  const pitchH = 580;

  ctx.fillStyle = "#165c3a";
  ctx.beginPath();
  ctx.roundRect(pitchX, pitchY, pitchW, pitchH, 16);
  ctx.fill();

  if (opts.svgElement) {
    try {
      const clone = opts.svgElement.cloneNode(true) as SVGSVGElement;
      clone.querySelectorAll('[data-export-ignore="true"]').forEach((el) => el.remove());
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      const xml = new XMLSerializer().serializeToString(clone);
      const blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      await new Promise<void>((resolve) => {
        const img = new Image();
        img.onload = () => {
          const pad = 16;
          const availW = pitchW - pad * 2;
          const availH = pitchH - pad * 2;
          const ratio = Math.min(availW / Math.max(1, img.width), availH / Math.max(1, img.height));
          const dw = img.width * ratio;
          const dh = img.height * ratio;
          ctx.drawImage(img, pitchX + (pitchW - dw) / 2, pitchY + (pitchH - dh) / 2, dw, dh);
          URL.revokeObjectURL(url);
          resolve();
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          resolve();
        };
        img.src = url;
      });
    } catch {
      // Fallback pitch rectangle already drawn
    }
  }

  // Metrics Grid (4 cards)
  const metricsY = 784;
  const cardW = (W - 104 - 36) / 4;
  const cardH = 132;
  const metrics = [
    {
      label: "PITCH AREA",
      value: `${opts.input.lengthM} × ${opts.input.widthM} m`,
      sub: `${Math.round(opts.estimate.areaPerPlayer)} m² / player`,
    },
    {
      label: "WORK STRUCTURE",
      value: `${opts.input.sets} × ${opts.input.minutesPerSet} min`,
      sub: `${opts.estimate.activeMinutes} active min`,
    },
    {
      label: "EST. HSR (19.8–25.2)",
      value: opts.estimate.hsrM !== null ? `${opts.estimate.hsrM} m` : "N/A",
      sub: opts.estimate.sprintM !== null ? `Sprint: ${opts.estimate.sprintM} m` : opts.estimate.mechanicalLoad + " mech.",
    },
    {
      label: "EST. DISTANCE",
      value: `${opts.estimate.totalDistanceM} m`,
      sub: `${opts.estimate.intensity} intensity`,
    },
  ];

  metrics.forEach((m, i) => {
    const cx = 52 + i * (cardW + 12);
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cx, metricsY, cardW, cardH, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#64748b";
    ctx.font = "700 15px system-ui, -apple-system, sans-serif";
    ctx.fillText(m.label, cx + 18, metricsY + 34);

    ctx.fillStyle = "#0f172a";
    ctx.font = "800 30px system-ui, -apple-system, sans-serif";
    ctx.fillText(m.value, cx + 18, metricsY + 78);

    ctx.fillStyle = "#0052B4";
    ctx.font = "600 17px system-ui, -apple-system, sans-serif";
    ctx.fillText(m.sub, cx + 18, metricsY + 108);
  });

  // Coaching notes / description box
  const notesY = 948;
  const notesH = 300;
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(52, notesY, W - 104, notesH, 16);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#0052B4";
  ctx.font = "700 18px system-ui, -apple-system, sans-serif";
  ctx.fillText("COACHING POINTS & RULES", 80, notesY + 42);

  ctx.fillStyle = "#334155";
  ctx.font = "500 23px system-ui, -apple-system, sans-serif";
  const body = opts.description?.trim() || "Adjust playing area and touch limits to match daily tactical and physical targets.";
  const lines = wrapText(ctx, body, W - 160, 6);
  lines.forEach((line, idx) => {
    ctx.fillText(line, 80, notesY + 86 + idx * 34);
  });

  // Footer
  ctx.fillStyle = "#64748b";
  ctx.font = "500 17px system-ui, -apple-system, sans-serif";
  ctx.fillText("Planning estimate (Dello Iacono et al., 2023) · training4performance.com", 52, H - 42);

  // Trigger download
  const a = document.createElement("a");
  const slug = (opts.title || "t4p-drill").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  a.download = `${slug || "t4p-drill"}-card.png`;
  a.href = canvas.toDataURL("image/png");
  a.click();
}