"use client";

// The illustrated backdrop: shown with no WebGL, on a weak device, after a 3D
// load error, with reduced motion, when the 3D flag is off, and while the 3D
// scene loads. Flat layers in the scene palette. With `parallax`, the layers
// sink at different speeds as the visitor climbs; the sky stays put.

import { useEffect, useRef } from "react";

import { SCENE_COLORS } from "./config";
import { subscribeProgress } from "./scroll-progress";

/** How far each layer sinks over the whole climb, in viewBox units. */
const SINK = { far: 20, near: 60, ground: 110 } as const;

const FAR_RIDGE =
  "M0 640 L140 590 L260 615 L420 540 L560 585 L700 545 L860 600 L1020 560 L1180 610 L1340 545 L1480 590 L1600 560 L1600 1400 L0 1400 Z";
// Broad base, the left rim, the caldera dip with its lake, then the summit cone
// on the right rim. The caldera sits right of the hero text on wide screens.
const NEAR_RIDGE =
  "M60 1400 L60 1000 L320 800 L560 640 L760 520 L860 450 L905 470 L930 506 L1090 506 L1120 470 L1160 380 L1210 270 L1250 300 L1340 420 L1470 600 L1600 760 L1600 1400 Z";
const LAKE = "M934 506 L1086 506 L1074 519 L946 519 Z";
const INNER_CONE = "M970 507 L994 489 L1006 494 L1022 507 Z";
const SUMMIT_ASH = "M1173 348 L1210 270 L1250 300 L1280 340 L1246 332 L1214 350 Z";
const TRAIL =
  "M900 955 L1150 880 L960 815 L1180 750 L1020 690 L1220 620 L1130 560 L1260 495 L1185 430 L1250 360 L1210 274";
const GROUND = "M0 950 L300 930 L620 958 L980 945 L1300 965 L1600 945 L1600 1400 L0 1400 Z";

function Hiker() {
  // Feet on the first leg of the trail, right of centre and still inside a phone's crop.
  return (
    <g transform="translate(990 928) scale(2.3)">
      <line x1="-6" y1="-12" x2="-9" y2="0" stroke={SCENE_COLORS.pack} strokeWidth="0.9" />
      <line x1="5" y1="-12" x2="8" y2="0" stroke={SCENE_COLORS.pack} strokeWidth="0.9" />
      <rect x="-3.4" y="-8" width="2.6" height="8" rx="1" fill="#3A3C35" />
      <rect x="0.8" y="-8" width="2.6" height="8" rx="1" fill="#3A3C35" />
      <rect x="-8.5" y="-19" width="5.5" height="10" rx="1.5" fill={SCENE_COLORS.pack} />
      <rect x="-4" y="-20" width="8" height="13" rx="3" fill={SCENE_COLORS.jacket} />
      <circle cx="0.4" cy="-23.6" r="3.2" fill="#C9A88F" />
    </g>
  );
}

export function SvgMountain({ parallax }: { readonly parallax: boolean }) {
  const far = useRef<SVGGElement>(null);
  const near = useRef<SVGGElement>(null);
  const ground = useRef<SVGGElement>(null);

  useEffect(() => {
    const layers = [
      [far.current, SINK.far],
      [near.current, SINK.near],
      [ground.current, SINK.ground],
    ] as const;
    const place = (progress: number) =>
      layers.forEach(([layer, sink]) => layer?.setAttribute("transform", `translate(0 ${(progress * sink).toFixed(1)})`));
    if (!parallax) {
      place(0);
      return;
    }
    return subscribeProgress(({ progress }) => place(progress));
  }, [parallax]);

  return (
    <svg
      viewBox="0 0 1600 1000"
      preserveAspectRatio="xMidYMax slice"
      className="absolute inset-0 h-full w-full"
      focusable="false"
      data-mountain-illustration
    >
      <rect width="1600" height="1000" fill={SCENE_COLORS.skyMidday} />
      <g ref={far}>
        <path d={FAR_RIDGE} fill={SCENE_COLORS.ridgeFar} />
      </g>
      <g ref={near}>
        <path d={NEAR_RIDGE} fill={SCENE_COLORS.ridgeNear} />
        <path d={SUMMIT_ASH} fill={SCENE_COLORS.ash} />
        <path d={LAKE} fill={SCENE_COLORS.lake} />
        <path d={INNER_CONE} fill={SCENE_COLORS.upperRock} />
        <path d={TRAIL} fill="none" stroke={SCENE_COLORS.trail} strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
        <Hiker />
      </g>
      <g ref={ground}>
        <path d={GROUND} fill={SCENE_COLORS.stone} />
      </g>
    </svg>
  );
}
