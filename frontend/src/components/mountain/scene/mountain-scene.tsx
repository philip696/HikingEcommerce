"use client";

// The 3D backdrop. Loaded with a dynamic import after the store has rendered,
// so three.js never blocks the page. Renders on demand: only while the smoothed
// scroll progress moves, plus a short tail so the stride settles.

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import type { PerspectiveCamera } from "three";

import { STATIC_PROGRESS } from "../config";
import { publishHikerAnchor } from "../hiker-anchor";
import { subscribeProgress } from "../scroll-progress";

import { createSceneController } from "./scene-controller";

const TAIL_MS = 600;
const MAX_FRAME_SECONDS = 0.1;
const DESKTOP_DPR = 1.5;

export type MountainSceneProps = {
  readonly reducedMotion: boolean;
  readonly onReady: () => void;
  readonly onLost: () => void;
};

type Live = {
  readonly progress: number;
  readonly speed: number;
  readonly footerOverlap: number;
  readonly lastMove: number;
};

function Climb({ reducedMotion, onReady }: Pick<MountainSceneProps, "reducedMotion" | "onReady">) {
  const controller = useMemo(() => createSceneController(), []);
  const scene = useThree((state) => state.scene);
  const invalidate = useThree((state) => state.invalidate);
  const live = useRef<Live>({ progress: STATIC_PROGRESS, speed: 0, footerOverlap: 0, lastMove: 0 });
  const ready = useRef(false);

  useEffect(() => {
    controller.attach(scene);
    return () => controller.detach(scene);
  }, [controller, scene]);

  useEffect(() => {
    if (reducedMotion) {
      live.current = { progress: STATIC_PROGRESS, speed: 0, footerOverlap: 0, lastMove: 0 };
      invalidate();
      return;
    }
    return subscribeProgress(({ progress, speed, footerOverlap }) => {
      live.current = { progress, speed, footerOverlap, lastMove: performance.now() };
      invalidate();
    });
  }, [reducedMotion, invalidate]);

  useFrame((state, delta) => {
    const { progress, speed, footerOverlap, lastMove } = live.current;
    const head = controller.frame(
      {
        progress,
        speed,
        dt: Math.min(delta, MAX_FRAME_SECONDS),
        width: state.size.width,
        height: state.size.height,
        footerOverlap,
        still: reducedMotion,
      },
      state.camera as PerspectiveCamera,
    );
    publishHikerAnchor(head);
    if (!reducedMotion && performance.now() - lastMove < TAIL_MS) state.invalidate();
    if (!ready.current) {
      ready.current = true;
      queueMicrotask(onReady);
    }
  });

  return (
    <>
      {controller.objects.map((object) => (
        <primitive key={object.uuid} object={object} />
      ))}
    </>
  );
}

export default function MountainScene({ reducedMotion, onReady, onLost }: MountainSceneProps) {
  const phone = useMemo(() => window.matchMedia("(max-width: 767px), (pointer: coarse)").matches, []);
  return (
    <Canvas
      frameloop="demand"
      flat
      dpr={[1, phone ? 1 : DESKTOP_DPR]}
      resize={{ scroll: false }}
      style={{ pointerEvents: "none" }}
      camera={{ fov: 50, near: 0.2, far: 700 }}
      gl={{ antialias: !phone, alpha: false, powerPreference: "default" }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener("webglcontextlost", (event) => {
          event.preventDefault();
          onLost();
        });
      }}
    >
      <Climb reducedMotion={reducedMotion} onReady={onReady} />
    </Canvas>
  );
}
