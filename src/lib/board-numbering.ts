/** Shirt-number helper for the tactics board. */
export interface NumberedToken {
  kind: string;
  color: string;
  label?: string | undefined;
}

/**
 * The number a newly added player should get: one more than the highest number
 * already worn by players of the same colour on the board (1 when there are none).
 */
export function nextPlayerNumber(tokens: NumberedToken[], color: string): number {
  let max = 0;
  for (const t of tokens) {
    if (t.kind !== "player" && t.kind !== "keeper") continue;
    if (t.color !== color) continue;
    const label = (t.label ?? "").trim();
    if (!/^\d+$/.test(label)) continue;
    max = Math.max(max, Number(label));
  }
  return max + 1;
}
