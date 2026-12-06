// Settings shared by the home page climb. NEXT_PUBLIC_* values are inlined at
// build time, so the flag must be read with its literal name.

/** The 3D scene is on unless NEXT_PUBLIC_MOUNTAIN_BACKDROP is exactly "false". */
export const MOUNTAIN_BACKDROP_ENABLED = process.env.NEXT_PUBLIC_MOUNTAIN_BACKDROP !== "false";

/** Mount Rinjani: the walk starts in the valley and ends on the summit. */
const ALTITUDE_START_M = 1150;
const ALTITUDE_END_M = 3726;

export function altitudeAt(progress: number): number {
  const p = Math.min(1, Math.max(0, progress));
  return Math.round(ALTITUDE_START_M + p * (ALTITUDE_END_M - ALTITUDE_START_M));
}

export function formatAltitude(meters: number): string {
  return `${meters.toLocaleString("en-US")} m`;
}

export type Quote = { readonly text: string; readonly attribution: string };

export const QUOTES = {
  calling: { text: "The mountains are calling and I must go.", attribution: "John Muir, 1873 letter" },
  tidings: {
    text: "Climb the mountains and get their good tidings.",
    attribution: "John Muir, Our National Parks, 1901",
  },
  summit: {
    text: "Heaven is under our feet as well as over our heads.",
    attribution: "Henry David Thoreau, Walden, 1854",
  },
} as const satisfies Record<string, Quote>;

/** Scene and illustration palette. */
export const SCENE_COLORS = {
  lowland: "#A9AE98",
  forest: "#6F7B63",
  rock: "#BDB3A0",
  upperRock: "#A89F8D",
  ash: "#E7E1D3",
  lake: "#8FA9AE",
  trail: "#F4F0E8",
  jacket: "#A5622F",
  pack: "#22241F",
  skyDawn: "#E3DACB",
  skyMidday: "#DCE3E2",
  skySummit: "#CFDDE2",
  ridgeFar: "#D6CDBB",
  ridgeNear: "#BDB3A0",
  stone: "#E9E4DA",
  cloud: "#F7F4EE",
} as const;
