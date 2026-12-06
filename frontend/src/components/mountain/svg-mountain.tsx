// Static backdrop for reduced capability: no WebGL, a weak device, Save-Data,
// or a 3D load error. It is also what shows while the 3D scene loads.

import { SCENE_COLORS } from "./config";
import type { ScreenPoint } from "./hiker-anchor";

const VIEW_WIDTH = 1600;
const VIEW_HEIGHT = 1000;
/** Top of the SVG hiker's head in viewBox units (see the hiker group below). */
const HIKER_HEAD = { x: 691, y: 790 };

/** Screen position of the SVG hiker's head for a full-viewport backdrop ("xMidYMax slice"). */
export function svgHikerAnchor(width: number, height: number): ScreenPoint {
  const scale = Math.max(width / VIEW_WIDTH, height / VIEW_HEIGHT);
  return {
    x: (width - VIEW_WIDTH * scale) / 2 + HIKER_HEAD.x * scale,
    y: height - VIEW_HEIGHT * scale + HIKER_HEAD.y * scale,
  };
}

const TRAIL =
  "M620 920 L700 820 L640 740 L780 680 L760 600 L1040 560 L840 500 L1080 450 L880 400 L1030 350 L925 300 L960 212";

export function SvgMountain() {
  return (
    <svg
      viewBox="0 0 1600 1000"
      preserveAspectRatio="xMidYMax slice"
      className="absolute inset-0 h-full w-full"
      focusable="false"
    >
      <rect width="1600" height="1000" fill={SCENE_COLORS.skyMidday} />
      <path
        d="M0 620 L120 540 L230 590 L380 450 L520 560 L640 500 L760 560 L1120 470 L1260 540 L1400 430 L1520 520 L1600 480 L1600 1000 L0 1000 Z"
        fill={SCENE_COLORS.rock}
        opacity="0.45"
      />
      <path
        d="M260 1000 L560 640 L700 560 L820 380 L900 250 L960 200 L1030 270 L1120 360 L1240 520 L1380 600 L1600 700 L1600 1000 Z"
        fill={SCENE_COLORS.rock}
      />
      <path
        d="M860 300 L900 250 L960 200 L1030 270 L1080 320 L1040 332 L1000 300 L965 338 L925 306 L890 332 Z"
        fill={SCENE_COLORS.snow}
      />
      <path
        d="M0 760 L180 690 L360 720 L520 640 L700 700 L860 620 L1040 690 L1200 640 L1400 720 L1600 680 L1600 1000 L0 1000 Z"
        fill={SCENE_COLORS.forest}
      />
      <path
        d="M0 860 L240 820 L520 870 L800 820 L1100 870 L1380 830 L1600 860 L1600 1000 L0 1000 Z"
        fill={SCENE_COLORS.lowland}
      />
      <path d={TRAIL} fill="none" stroke={SCENE_COLORS.trail} strokeWidth="4" strokeLinejoin="round" />
      <g transform="translate(690 832) scale(1.7)">
        <rect x="-3.5" y="-7" width="2.5" height="7" fill="#36403D" />
        <rect x="1" y="-7" width="2.5" height="7" fill="#36403D" />
        <rect x="-9" y="-17" width="5.5" height="9" rx="1" fill={SCENE_COLORS.pack} />
        <rect x="-4" y="-18" width="8" height="12" rx="3" fill={SCENE_COLORS.jacket} />
        <circle cx="0.5" cy="-21.5" r="3.2" fill="#D8B49A" />
        <line x1="4" y1="-11" x2="8" y2="0" stroke="#8A8F8C" strokeWidth="1" />
      </g>
    </svg>
  );
}
