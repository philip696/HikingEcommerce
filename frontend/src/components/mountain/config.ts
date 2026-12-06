// Settings shared by the home page mountain backdrop. NEXT_PUBLIC_* values are
// inlined at build time, so the flag must be read with its literal name.

/** On unless NEXT_PUBLIC_MOUNTAIN_BACKDROP is exactly "false". */
export const MOUNTAIN_BACKDROP_ENABLED = process.env.NEXT_PUBLIC_MOUNTAIN_BACKDROP !== "false";

/** Progress used for the static frame (reduced motion): halfway up, midday. */
export const STATIC_PROGRESS = 0.5;

const ALTITUDE_START_M = 1200;
const ALTITUDE_END_M = 2900;

export function altitudeAt(progress: number): number {
  const p = Math.min(1, Math.max(0, progress));
  return Math.round(ALTITUDE_START_M + p * (ALTITUDE_END_M - ALTITUDE_START_M));
}

export function formatAltitude(meters: number): string {
  return `${meters.toLocaleString("en-US")} m`;
}

export type Quote = { text: string; attribution: string };

export const QUOTES: readonly Quote[] = [
  { text: "The mountains are calling and I must go.", attribution: "John Muir, 1873 letter" },
  {
    text: "Climb the mountains and get their good tidings.",
    attribution: "John Muir, Our National Parks, 1901",
  },
];

/** Scene-only palette. The UI keeps the project's own tokens. */
export const SCENE_COLORS = {
  lowland: "#7F9C8B",
  forest: "#3F6B5B",
  rock: "#A9A59A",
  snow: "#EEF1EE",
  trail: "#D8CFBC",
  jacket: "#B5532B",
  pack: "#2F6B57",
  skyDawn: "#E9D8CF",
  skyMidday: "#CFE0E8",
  skyAboveClouds: "#BFD6E4",
} as const;
