/** Metres between ingredient spots: room for a real packet or bowl on each. */
const SPACING = { x: 0.19, z: 0.17 };
/** Distance from Luca's feet to the first row. */
const FIRST_ROW = 0.17;

/** Counter positions [x, z] in metres for `count` ingredients, in centred rows between Luca and the user (+z). */
export function spotPositions(count: number): [number, number][] {
  const columns = count > 6 ? 4 : 3;
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / columns);
    const inRow = Math.min(columns, count - row * columns);
    return [((index % columns) - (inRow - 1) / 2) * SPACING.x, FIRST_ROW + row * SPACING.z];
  });
}

/** Degrees to turn something at `from` around the vertical axis so its front (+z) faces `to`. Both are [x, y, z]. */
export function facingAngle(from: number[], to: number[]): number {
  return (Math.atan2(to[0] - from[0], to[2] - from[2]) * 180) / Math.PI;
}
