// Everything that is a pure function of scroll progress: where the hiker is on
// the trail, the camera pose, the sky colour and the sun. These run every
// rendered frame, so they write into caller-owned vectors instead of
// allocating (the one place this code mutates, on purpose).

import { Color, Vector3 } from "three";

import { SCENE_COLORS } from "../config";

import { clamp01, smoothstep, type TerrainData } from "./terrain-data";

/** The hiker reaches the summit at this progress and then stands there. */
export const WALK_END = 0.93;
/** In the final 15% the camera eases round to a side view of summit, lake and sky. */
export const SIDE_VIEW_START = 0.85;
const DIRECTION_WINDOW = 0.05;
/** At the trailhead the camera looks a little higher, leaving sky room above the hiker. */
const TRAILHEAD_END = 0.08;
const TRAILHEAD_LOOK_LIFT = 2.2;
/** Side view: back from the summit away from the lake, out to the side and up. */
const SIDE_BACK = 15;
const SIDE_OUT = 14;
const SIDE_UP = 7;
const SIDE_LOOK_AHEAD = 20;
const SIDE_LOOK_DROP = 7;

const UP = new Vector3(0, 1, 0);

export function trailParam(progress: number): number {
  return clamp01(progress / WALK_END);
}

export type Framing = { readonly portrait: boolean };

const tmpHiker = new Vector3();
const tmpA = new Vector3();
const tmpB = new Vector3();
const tmpDir = new Vector3();
const tmpRight = new Vector3();
const tmpUphill = new Vector3();
const behindTarget = new Vector3();
const sidePosition = new Vector3();
const sideTarget = new Vector3();
const tmpSummit = new Vector3();
const tmpToLake = new Vector3();
const tmpOut = new Vector3();

/** Hiker position on the rendered surface at trail parameter t. */
export function hikerPosition(terrain: TerrainData, t: number, out: Vector3): Vector3 {
  terrain.trail.getPointAt(t, out);
  out.y = terrain.heightAt(out.x, out.z);
  return out;
}

/** Horizontal walking direction at t (unit vector). */
export function walkDirection(terrain: TerrainData, t: number, out: Vector3): Vector3 {
  terrain.trail.getTangentAt(Math.min(t, 0.9999), out);
  out.y = 0;
  return out.normalize();
}

/** A calm "up the trail" direction: the chord over a window, leaning to the summit. */
function viewDirection(terrain: TerrainData, t: number, hiker: Vector3, out: Vector3): Vector3 {
  terrain.trail.getPointAt(Math.max(0, t - DIRECTION_WINDOW), tmpA);
  terrain.trail.getPointAt(Math.min(1, t + DIRECTION_WINDOW), tmpB);
  out.subVectors(tmpB, tmpA).setY(0).normalize();
  tmpUphill.set(-hiker.x, 0, -hiker.z);
  if (tmpUphill.lengthSq() > 4) out.multiplyScalar(0.45).addScaledVector(tmpUphill.normalize(), 0.55);
  return out.normalize();
}

/** The closing shot: the hiker small on the summit, the caldera lake beyond, open sky above. */
function sideView(terrain: TerrainData, portrait: boolean, outPosition: Vector3, outTarget: Vector3): void {
  const summit = hikerPosition(terrain, 1, tmpSummit);
  tmpToLake.set(-summit.x, 0, -summit.z).normalize();
  tmpOut.crossVectors(tmpToLake, UP).normalize();
  const pull = portrait ? 1.35 : 1;
  outPosition
    .copy(summit)
    .addScaledVector(tmpToLake, -SIDE_BACK * pull)
    .addScaledVector(tmpOut, SIDE_OUT * pull)
    .addScaledVector(UP, SIDE_UP);
  outTarget
    .copy(summit)
    .addScaledVector(tmpToLake, SIDE_LOOK_AHEAD)
    .addScaledVector(UP, -SIDE_LOOK_DROP);
}

export function cameraPose(
  terrain: TerrainData,
  progress: number,
  framing: Framing,
  outPosition: Vector3,
  outTarget: Vector3,
): void {
  const t = trailParam(progress);
  const hiker = hikerPosition(terrain, t, tmpHiker);
  const dir = viewDirection(terrain, t, hiker, tmpDir);
  tmpRight.crossVectors(dir, UP).normalize();

  const trailhead = 1 - smoothstep(0, TRAILHEAD_END, progress);
  const distance = framing.portrait ? 9 : 8;
  outPosition
    .copy(hiker)
    .addScaledVector(dir, -distance)
    .addScaledVector(UP, 3)
    .addScaledVector(tmpRight, framing.portrait ? 0.6 : 1.2);
  behindTarget
    .copy(hiker)
    .addScaledVector(dir, 12)
    .addScaledVector(UP, (framing.portrait ? 3.4 : 2.8) + TRAILHEAD_LOOK_LIFT * trailhead);

  const side = smoothstep(SIDE_VIEW_START, 1, progress);
  if (side > 0) {
    sideView(terrain, framing.portrait, sidePosition, sideTarget);
    outPosition.lerp(sidePosition, side);
    outTarget.lerpVectors(behindTarget, sideTarget, side);
  } else {
    outTarget.copy(behindTarget);
  }

  const ground = terrain.heightAt(outPosition.x, outPosition.z) + 1.4;
  if (outPosition.y < ground) outPosition.y = ground;
}

const SKY_KEYS = [
  new Color(SCENE_COLORS.skyDawn),
  new Color(SCENE_COLORS.skyMidday),
  new Color(SCENE_COLORS.skySummit),
];
const SUN_KEYS = [new Color("#F6D9BE"), new Color("#FFF7EC"), new Color("#FFFFFF")];

function threeKey(keys: readonly Color[], progress: number, out: Color): Color {
  const p = clamp01(progress);
  return p < 0.5 ? out.lerpColors(keys[0], keys[1], p / 0.5) : out.lerpColors(keys[1], keys[2], (p - 0.5) / 0.5);
}

export function skyColor(progress: number, out: Color): Color {
  return threeKey(SKY_KEYS, progress, out);
}

export function sunColor(progress: number, out: Color): Color {
  return threeKey(SUN_KEYS, progress, out);
}

/** Sun direction: low in the east at dawn, high and to the south by the summit. */
export function sunPosition(progress: number, out: Vector3): Vector3 {
  const p = clamp01(progress);
  const elevation = ((6 + p * 52) * Math.PI) / 180;
  const azimuth = ((10 + p * 55) * Math.PI) / 180;
  return out.set(Math.cos(elevation) * Math.cos(azimuth), Math.sin(elevation), Math.cos(elevation) * Math.sin(azimuth)).multiplyScalar(150);
}

export function fogRange(progress: number): { near: number; far: number } {
  const p = clamp01(progress);
  return { near: 30 + p * 30, far: 210 + p * 120 };
}
