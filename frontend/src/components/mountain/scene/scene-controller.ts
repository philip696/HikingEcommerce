// Owns the three.js objects and applies one frame of the climb from a scroll
// progress value. Kept outside React: three.js scene graphs are mutable by
// design, and the per-frame work must not allocate.

import { Color, Fog, Vector3, type Group, type PerspectiveCamera, type Scene } from "three";

import type { ScreenPoint } from "../hiker-anchor";

import { HIKER_HEAD_TOP, buildHiker } from "./hiker";
import {
  WALK_END,
  cameraPose,
  fogRange,
  hikerPosition,
  skyColor,
  sunColor,
  sunPosition,
  trailParam,
  walkDirection,
} from "./stage";
import { buildTerrain, smoothstep } from "./terrain-data";
import { buildWorld } from "./world";

const MAX_STEP_RATE = 12;
const STEP_RATE_PER_SPEED = 45;
const STRIDE_PER_SPEED = 7;
const STRIDE_SETTLE_PER_SECOND = 10;
const CLOUD_DRIFT = 0.012;
const PORTRAIT_ASPECT = 0.8;

export type FrameInput = {
  readonly progress: number;
  /** Rate of change of progress per second; 0 when still. */
  readonly speed: number;
  readonly dt: number;
  /** Canvas size in CSS pixels (the canvas fills the viewport). */
  readonly width: number;
  readonly height: number;
  /** Footer reach into the viewport, px; the view shifts up by half to keep the summit in sight. */
  readonly footerOverlap: number;
  /** When true, nothing moves on its own (no stride, no cloud drift). */
  readonly still: boolean;
};

export type SceneController = {
  readonly objects: readonly Group[];
  readonly attach: (scene: Scene) => void;
  readonly detach: (scene: Scene) => void;
  /** Applies one frame and returns where the hiker's head is on screen. */
  readonly frame: (input: FrameInput, camera: PerspectiveCamera) => ScreenPoint;
};

export function createSceneController(): SceneController {
  const terrain = buildTerrain();
  const world = buildWorld(terrain);
  const hiker = buildHiker();
  const background = new Color();
  const fog = new Fog(new Color(), 30, 210);
  const sunTint = new Color();
  const cameraPosition = new Vector3();
  const cameraTarget = new Vector3();
  const direction = new Vector3();
  const head = new Vector3();
  let phase = 0;
  let stride = 0;

  const frame = (input: FrameInput, camera: PerspectiveCamera): ScreenPoint => {
    const { progress, speed, dt, still, width, height } = input;
    const portrait = width / Math.max(1, height) < PORTRAIT_ASPECT;

    const fov = portrait ? 62 : 50;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }

    skyColor(progress, background);
    fog.color.copy(background);
    const range = fogRange(progress);
    fog.near = range.near;
    fog.far = range.far;
    sunPosition(progress, world.sun.position);
    world.sun.color.copy(sunColor(progress, sunTint));
    world.sun.intensity = 1.9 + 0.8 * Math.min(1, progress * 2);
    world.hemisphere.color.copy(background);

    const t = trailParam(progress);
    hikerPosition(terrain, t, hiker.group.position);
    walkDirection(terrain, t, direction);
    hiker.group.rotation.y = Math.atan2(direction.x, direction.z);

    const walking = !still && progress < WALK_END;
    const stepRate = walking ? Math.min(MAX_STEP_RATE, speed * STEP_RATE_PER_SPEED) : 0;
    const strideGoal = walking ? Math.min(1, speed * STRIDE_PER_SPEED) : 0;
    phase += stepRate * dt;
    stride += (strideGoal - stride) * (1 - Math.exp(-STRIDE_SETTLE_PER_SECOND * dt));
    hiker.pose(phase, stride, smoothstep(WALK_END, WALK_END + 0.04, progress));

    if (!still) world.clouds.rotation.y += CLOUD_DRIFT * dt;

    cameraPose(terrain, progress, { portrait }, cameraPosition, cameraTarget);
    camera.position.copy(cameraPosition);
    camera.lookAt(cameraTarget);
    const shift = Math.round(input.footerOverlap / 2);
    if (shift > 0) camera.setViewOffset(width, height, 0, shift, width, height);
    else if (camera.view?.enabled) camera.clearViewOffset();
    camera.updateMatrixWorld();

    head.copy(hiker.group.position).setY(hiker.group.position.y + HIKER_HEAD_TOP).project(camera);
    return { x: ((head.x + 1) / 2) * width, y: ((1 - head.y) / 2) * height };
  };

  return {
    objects: [world.group, hiker.group],
    attach: (scene) => {
      scene.background = background;
      scene.fog = fog;
    },
    detach: (scene) => {
      scene.background = null;
      scene.fog = null;
      world.dispose();
      hiker.dispose();
    },
    frame,
  };
}
