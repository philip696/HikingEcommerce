"use client";

// The fixed scene behind the home page. The illustration renders first (and on
// the server). When 3D is allowed, the scene is imported after the page has
// loaded and fades in over it once its first frame is drawn. Any 3D failure,
// reduced motion, or the flag being off keeps the illustration.

import { useCallback, useEffect, useState, type ComponentType } from "react";

import { AltitudeReadout } from "./altitude-readout";
import { afterPageSettles, canRender3D } from "./capability";
import { SceneBoundary } from "./scene-boundary";
import type { MountainSceneProps } from "./scene/mountain-scene";
import { SvgMountain } from "./svg-mountain";
import { useReducedMotion } from "./use-reduced-motion";

type Scene = ComponentType<MountainSceneProps>;

type Props = {
  /** False when NEXT_PUBLIC_MOUNTAIN_BACKDROP is "false": the 3D code is never loaded. */
  readonly allow3D: boolean;
};

export function MountainBackdrop({ allow3D }: Props) {
  const reducedMotion = useReducedMotion();
  const [scene, setScene] = useState<{ Component: Scene } | null>(null);
  const [shown, setShown] = useState(false);
  const [failed, setFailed] = useState(false);
  const want3D = allow3D && !reducedMotion;

  useEffect(() => {
    if (!want3D || !canRender3D()) return;
    let cancelled = false;
    const cancel = afterPageSettles(() => {
      import("./scene/mountain-scene")
        .then((mod) => {
          if (!cancelled) setScene({ Component: mod.default });
        })
        .catch((error: unknown) => {
          console.warn("Mountain backdrop: 3D scene failed to load, showing the illustration.", error);
          if (!cancelled) setFailed(true);
        });
    });
    return () => {
      cancelled = true;
      cancel();
    };
  }, [want3D]);

  const onFail = useCallback(() => setFailed(true), []);
  const onReady = useCallback(() => setShown(true), []);
  const Scene = want3D && !failed ? scene?.Component : undefined;

  return (
    <>
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-20">
        <SvgMountain parallax={!reducedMotion} />
        {Scene && (
          <div
            data-mountain-scene={shown ? "ready" : "loading"}
            className={`absolute inset-0 transition-opacity duration-500 ${shown ? "opacity-100" : "opacity-0"}`}
          >
            <SceneBoundary onError={onFail}>
              <Scene onReady={onReady} onLost={onFail} />
            </SceneBoundary>
          </div>
        )}
      </div>
      {!reducedMotion && <AltitudeReadout />}
    </>
  );
}
