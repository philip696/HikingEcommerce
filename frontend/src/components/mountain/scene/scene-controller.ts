// Owns the three.js objects and applies one frame of the climb from a scroll
// progress value. Kept outside React: three.js scene graphs are mutable by
// design, and the per-frame work must not allocate.

import { Color, Fog, Vector3, type Group, type PerspectiveCamera, type Scene } from "three";

import { buildHiker } from "./hiker";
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
const PORTRAIT_ASPECT = 0.8;
/** Clouds drift round the mountain over the last stretch of the climb. */
const CLOUD_DRIFT_START = 0.7;
const CLOUD_DRIFT_ANGLE = 0.35;
/** Hero framing: the hiker right of centre on wide screens, below the text on tall ones. */
const HERO_END = 0.1;
const HERO_SHIFT_X = 0.17;
const HERO_SHIFT_Y = 0.05;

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
};

export type SceneController = {
  readonly objects: readonly Group[];
  readonly attach: (scene: Scene) => void;
  readonly detach: (scene: Scene) => void;
  /** Applies one frame of the climb to the scene and camera. */
  readonly frame: (input: FrameInput, camera: PerspectiveCamera) => void;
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
  let phase = 0;
  let stride = 0;

  const frame = (input: FrameInput, camera: PerspectiveCamera): void => {
    const { progress, speed, dt, width, height } = input;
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

    const walking = progress < WALK_END;
    const stepRate = walking ? Math.min(MAX_STEP_RATE, speed * STEP_RATE_PER_SPEED) : 0;
    const strideGoal = walking ? Math.min(1, speed * STRIDE_PER_SPEED) : 0;
    phase += stepRate * dt;
    stride += (strideGoal - stride) * (1 - Math.exp(-STRIDE_SETTLE_PER_SECOND * dt));
    hiker.pose(phase, stride, smoothstep(WALK_END, WALK_END + 0.04, progress));

    const drift = smoothstep(CLOUD_DRIFT_START, 1, progress);
    world.clouds.visible = progress > CLOUD_DRIFT_START - 0.1;
    world.clouds.rotation.y = CLOUD_DRIFT_ANGLE * drift;

    cameraPose(terrain, progress, { portrait }, cameraPosition, cameraTarget);
    camera.position.copy(cameraPosition);
    camera.lookAt(cameraTarget);
    // Shift the image, not the camera: the hero framing at the start, and up by
    // half the footer's reach at the end so the summit stays in sight.
    const hero = 1 - smoothstep(0, HERO_END, progress);
    const shiftX = portrait ? 0 : -Math.round(width * HERO_SHIFT_X * hero);
    const shiftY = Math.round(input.footerOverlap / 2) - (portrait ? Math.round(height * HERO_SHIFT_Y * hero) : 0);
    if (shiftX !== 0 || shiftY !== 0) camera.setViewOffset(width, height, shiftX, shiftY, width, height);
    else if (camera.view?.enabled) camera.clearViewOffset();
    camera.updateMatrixWorld();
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
