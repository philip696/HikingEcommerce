"use client";

// The fixed scene behind the home page. The static SVG renders first (and on
// the server); the 3D scene is imported after the page has loaded and fades in
// over it once its first frame is drawn. Any 3D failure falls back to the SVG.

import { useCallback, useEffect, useState, type ComponentType } from "react";

import { AltitudeReadout } from "./altitude-readout";
import { afterPageSettles, canRender3D } from "./capability";
import { publishHikerAnchor } from "./hiker-anchor";
import { SceneBoundary } from "./scene-boundary";
import type { MountainSceneProps } from "./scene/mountain-scene";
import { SvgMountain, svgHikerAnchor } from "./svg-mountain";
import { useReducedMotion } from "./use-reduced-motion";

type Scene = ComponentType<MountainSceneProps>;

export function MountainBackdrop() {
  const reducedMotion = useReducedMotion();
  const [scene, setScene] = useState<{ Component: Scene } | null>(null);
  const [shown, setShown] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!canRender3D()) return;
    let cancelled = false;
    const cancel = afterPageSettles(() => {
      import("./scene/mountain-scene")
        .then((mod) => {
          if (!cancelled) setScene({ Component: mod.default });
        })
        .catch((error: unknown) => {
          console.warn("Mountain backdrop: 3D scene failed to load, showing the static backdrop.", error);
          if (!cancelled) setFailed(true);
        });
    });
    return () => {
      cancelled = true;
      cancel();
    };
  }, []);

  const sceneActive = Boolean(scene) && shown && !failed;

  // While the SVG is the visible backdrop, the bubble points at the SVG hiker.
  useEffect(() => {
    if (sceneActive) return;
    const publish = () => publishHikerAnchor(svgHikerAnchor(window.innerWidth, window.innerHeight));
    publish();
    window.addEventListener("resize", publish);
    return () => window.removeEventListener("resize", publish);
  }, [sceneActive]);

  const onFail = useCallback(() => setFailed(true), []);
  const onReady = useCallback(() => setShown(true), []);
  const Scene = failed ? null : scene?.Component;

  return (
    <>
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-20">
        <SvgMountain />
        {Scene && (
          <div
            data-mountain-scene={shown ? "ready" : "loading"}
            className={`absolute inset-0 transition-opacity duration-500 motion-reduce:transition-none ${shown ? "opacity-100" : "opacity-0"}`}
          >
            <SceneBoundary onError={onFail}>
              <Scene reducedMotion={reducedMotion} onReady={onReady} onLost={onFail} />
            </SceneBoundary>
          </div>
        )}
      </div>
      <AltitudeReadout reducedMotion={reducedMotion} />
    </>
  );
}
