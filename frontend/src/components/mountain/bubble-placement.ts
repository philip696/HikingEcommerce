// Pure placement for the trailhead speech bubble: above the hiker's head when
// there is room, otherwise beside it, never outside the free area.

import type { ScreenPoint } from "./hiker-anchor";

/** "free": no room by the hiker, so it sits in the open space below the hero, without a tail. */
export type BubbleSide = "above" | "right" | "left" | "free";

export type Placement = {
  readonly x: number;
  readonly y: number;
  readonly side: BubbleSide;
  /** Tail offset along the bubble edge that faces the hiker, in px. */
  readonly tail: number;
};

export type Box = { readonly top: number; readonly bottom: number; readonly left: number; readonly right: number };

const GAP_PX = 18;
const TAIL_INSET_PX = 22;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function placeBubble(
  head: ScreenPoint,
  size: { readonly width: number; readonly height: number },
  free: Box,
): Placement | null {
  const headInView = head.y >= free.top && head.y <= free.bottom + size.height;
  const aboveY = head.y - GAP_PX - size.height;
  if (headInView && aboveY >= free.top) {
    const x = clamp(head.x - size.width / 2, free.left, free.right - size.width);
    return { x, y: aboveY, side: "above", tail: clamp(head.x - x, TAIL_INSET_PX, size.width - TAIL_INSET_PX) };
  }

  const y = clamp(head.y - size.height * 0.4, free.top, free.bottom - size.height);
  if (y < free.top) return null;
  const tail = clamp(head.y - y, TAIL_INSET_PX, size.height - TAIL_INSET_PX);
  if (headInView && head.x + GAP_PX + size.width <= free.right) return { x: head.x + GAP_PX, y, side: "right", tail };
  if (headInView && head.x - GAP_PX - size.width >= free.left) {
    return { x: head.x - GAP_PX - size.width, y, side: "left", tail };
  }
  const x = clamp(head.x - size.width / 2, free.left, free.right - size.width);
  return { x, y: free.bottom - size.height, side: "free", tail: 0 };
}
