"use client";

// The hiker's speech bubble at the trailhead, with a big "Shop Now" button. It
// points at the hiker's head on screen and shows only near the top of the page,
// in the open space between the hero and the first section, so it never covers
// store content. Hidden (and out of the tab order) everywhere else.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { placeBubble, type BubbleSide, type Placement } from "./bubble-placement";
import { subscribeHikerAnchor, type ScreenPoint } from "./hiker-anchor";

/** Show while the page is scrolled less than this share of the viewport. */
const SHOW_WITHIN_VIEWPORT_SHARE = 0.15;
const EDGE_PX = 12;
const SECTION_GAP_PX = 56;

const TAIL_CLASS: Record<BubbleSide, string> = {
  above: "-bottom-[7px] -translate-x-1/2",
  right: "-left-[7px] -translate-y-1/2",
  left: "-right-[7px] -translate-y-1/2",
  free: "hidden",
};

export function TrailheadBubble() {
  const bubbleRef = useRef<HTMLDivElement>(null);
  const tailRef = useRef<HTMLSpanElement>(null);
  const [placement, setPlacement] = useState<Placement | null>(null);

  useEffect(() => {
    const bubble = bubbleRef.current;
    const tail = tailRef.current;
    const stage = bubble?.closest<HTMLElement>("[data-trailhead]");
    const hero = stage?.querySelector("section");
    if (!bubble || !tail || !stage || !hero) return;
    let head: ScreenPoint | null = null;
    let shownSide: BubbleSide | null = null;

    const update = () => {
      const near = window.scrollY < window.innerHeight * SHOW_WITHIN_VIEWPORT_SHARE;
      const next =
        head && near
          ? placeBubble(
              head,
              { width: bubble.offsetWidth, height: bubble.offsetHeight },
              {
                top: hero.getBoundingClientRect().bottom + EDGE_PX,
                bottom: Math.min(window.innerHeight - EDGE_PX, stage.getBoundingClientRect().bottom + SECTION_GAP_PX - EDGE_PX),
                left: EDGE_PX,
                right: window.innerWidth - EDGE_PX,
              },
            )
          : null;
      if (next) {
        bubble.style.transform = `translate(${Math.round(next.x)}px, ${Math.round(next.y)}px)`;
        if (next.side === "above") {
          tail.style.left = `${Math.round(next.tail)}px`;
          tail.style.top = "";
        } else {
          tail.style.top = `${Math.round(next.tail)}px`;
          tail.style.left = "";
        }
      }
      // Re-render only when the bubble appears, hides or changes side.
      const side = next?.side ?? null;
      if (side !== shownSide) {
        shownSide = side;
        setPlacement(next);
      }
    };

    const unsubscribe = subscribeHikerAnchor((point) => {
      head = point;
      update();
    });
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      unsubscribe();
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  const side = placement?.side ?? "above";
  return (
    <div
      ref={bubbleRef}
      data-trailhead-bubble={placement ? "shown" : "hidden"}
      className={`fixed top-0 left-0 z-10 w-[13rem] rounded-hero bg-surface p-4 sm:w-[17rem] sm:p-5 ${placement ? "visible" : "invisible"}`}
    >
      <span ref={tailRef} aria-hidden="true" className={`absolute size-3.5 rotate-45 bg-surface ${TAIL_CLASS[side]}`} />
      <p className="relative leading-snug font-semibold text-ink sm:text-lg">Ready to head up? Grab your gear at the trailhead.</p>
      <Link href="/search" className="btn btn-primary relative mt-4 min-h-14 w-full text-lg">
        Shop Now
      </Link>
    </div>
  );
}
