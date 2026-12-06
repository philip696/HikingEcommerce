"use client";

// Decorative altitude chip, fixed at the bottom left behind the content. It
// lifts above the footer when the footer scrolls into view. Text is written
// straight to the DOM so scrolling never re-renders React.

import { useEffect, useRef } from "react";

import { STATIC_PROGRESS, altitudeAt, formatAltitude } from "./config";
import { subscribeProgress } from "./scroll-progress";

const FOOTER_GAP_PX = 12;

export function AltitudeReadout({ reducedMotion }: { readonly reducedMotion: boolean }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const box = boxRef.current;
    const text = textRef.current;
    if (!box || !text) return;
    const footer = document.querySelector("body > footer");
    let shownMeters = -1;

    const place = () => {
      const overlap = footer ? window.innerHeight - footer.getBoundingClientRect().top : 0;
      box.style.transform = overlap > 0 ? `translateY(${-(overlap + FOOTER_GAP_PX)}px)` : "";
    };
    const show = (progress: number) => {
      const meters = altitudeAt(progress);
      if (meters === shownMeters) return;
      shownMeters = meters;
      text.textContent = formatAltitude(meters);
    };

    place();
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    const unsubscribe = reducedMotion
      ? (show(STATIC_PROGRESS), () => {})
      : subscribeProgress(({ progress }) => show(progress));
    return () => {
      window.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
      unsubscribe();
    };
  }, [reducedMotion]);

  return (
    <div
      ref={boxRef}
      aria-hidden="true"
      data-altitude
      className="tabular pointer-events-none fixed bottom-5 left-5 -z-10 rounded-input bg-mist/95 px-3 py-1.5 text-sm font-semibold text-ink backdrop-blur-[10px]"
    >
      <span ref={textRef}>{formatAltitude(altitudeAt(0))}</span>
    </div>
  );
}
