// Where the hiker's head is on screen, in viewport pixels. Published by the 3D
// scene each rendered frame (or by the static SVG backdrop) so the trailhead
// speech bubble can point at the hiker.

export type ScreenPoint = { readonly x: number; readonly y: number };

type Listener = (point: ScreenPoint | null) => void;

const listeners = new Set<Listener>();
let current: ScreenPoint | null = null;

export function publishHikerAnchor(point: ScreenPoint | null): void {
  const same =
    point !== null && current !== null && Math.abs(point.x - current.x) < 0.5 && Math.abs(point.y - current.y) < 0.5;
  if (same) return;
  current = point;
  listeners.forEach((listener) => listener(point));
}

/** Calls back right away with the latest point, then on every change. */
export function subscribeHikerAnchor(listener: Listener): () => void {
  listeners.add(listener);
  listener(current);
  return () => {
    listeners.delete(listener);
  };
}
