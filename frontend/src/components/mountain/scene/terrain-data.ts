// Procedural volcano inspired by Mount Rinjani: a broad base, a caldera with a
// crater lake, a summit cone rising on the south rim and a small cone inside the
// caldera. A seeded height field with a switchback trail flattened into the
// outer slope. Pure data, no rendering: the same seed gives the same mountain.
// A simplification, not a geographic model.

import { createNoise2D, type NoiseFunction2D } from "simplex-noise";
import { CatmullRomCurve3, Vector3 } from "three";

export const TERRAIN_SIZE = 240;
export const TERRAIN_SEGMENTS = 128;
const GRID = TERRAIN_SEGMENTS + 1;
const CELL = TERRAIN_SIZE / TERRAIN_SEGMENTS;
const HALF = TERRAIN_SIZE / 2;

const SEED = 3726;
const HEIGHT_SCALE = 60;
const BASE_RADIUS = 112;

/** The caldera is centred on the origin. */
export const CALDERA_RIM_RADIUS = 40;
const CALDERA_FLOOR = 0.26;
const CALDERA_WALL_START = 27;
/** Summit cone on the south rim, where the trail ends. */
export const SUMMIT = { x: 8, z: 40 } as const;
const SUMMIT_RADIUS = 27;
const SUMMIT_LIFT = 0.5;
/** The small young cone inside the caldera. */
const INNER_CONE = { x: -9, z: -10, radius: 10, lift: 0.17 } as const;
export const LAKE_RADIUS = 34;
/** Lake surface height, a little above the caldera floor. */
export const LAKE_LEVEL = CALDERA_FLOOR * HEIGHT_SCALE + 1.6;

const SWITCHBACKS = 7;
const TRAIL_START = { x: 30, z: 100 };
const TRAIL_SAMPLES = 900;
const TRAIL_FLAT_HALF_WIDTH = 1.5;
const TRAIL_FLAT_FALLOFF = 3.2;
const BUCKET = 6;

export function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Small seeded PRNG (mulberry32). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fbm(noise: NoiseFunction2D, x: number, z: number): number {
  let sum = 0;
  let amp = 1;
  let freq = 0.018;
  let norm = 0;
  for (let octave = 0; octave < 4; octave += 1) {
    sum += noise(x * freq, z * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.1;
  }
  return sum / norm;
}

function outerSlope(r: number): number {
  return Math.pow(Math.max(0, 1 - r / BASE_RADIUS), 1.4);
}

function bump(x: number, z: number, cx: number, cz: number, radius: number, power: number): number {
  return Math.pow(Math.max(0, 1 - Math.hypot(x - cx, z - cz) / radius), power);
}

function baseHeight(noise: NoiseFunction2D, x: number, z: number): number {
  const r = Math.hypot(x, z * 0.94);
  const rim = outerSlope(CALDERA_RIM_RADIUS);
  // Inside the rim the ground falls steeply to a flat caldera floor.
  const shell =
    r >= CALDERA_RIM_RADIUS
      ? outerSlope(r)
      : CALDERA_FLOOR + (rim - CALDERA_FLOOR) * smoothstep(CALDERA_WALL_START, CALDERA_RIM_RADIUS, r);
  const summit = bump(x, z, SUMMIT.x, SUMMIT.z, SUMMIT_RADIUS, 1.6) * SUMMIT_LIFT;
  const inner = bump(x, z, INNER_CONE.x, INNER_CONE.z, INNER_CONE.radius, 1.2) * INNER_CONE.lift;
  const mass = shell + summit + inner;
  // The caldera floor stays calm so the lake covers it evenly.
  const calm = r < CALDERA_WALL_START ? 0.25 : 1;
  const roughness = (0.03 + 0.07 * mass) * calm;
  const height = (mass + fbm(noise, x, z) * roughness) * HEIGHT_SCALE;
  const edge = 1 - smoothstep(HALF - 28, HALF - 2, Math.max(Math.abs(x), Math.abs(z)));
  return Math.max(-0.4, height * edge);
}

/** Turn points of the switchbacks, valley to summit, on the south face. */
function trailControlPoints(): Array<{ x: number; z: number }> {
  const legs = SWITCHBACKS + 1;
  const end = { x: SUMMIT.x, z: SUMMIT.z + 1 };
  const turns = Array.from({ length: SWITCHBACKS }, (_, i) => {
    const k = i + 1;
    const f = k / legs;
    const halfWidth = 30 + (6 - 30) * f;
    const centre = TRAIL_START.x + (end.x - TRAIL_START.x) * f;
    return { x: centre + (k % 2 === 1 ? -halfWidth : halfWidth), z: TRAIL_START.z + (end.z - TRAIL_START.z) * f };
  });
  return [TRAIL_START, ...turns, end];
}

type TrailIndex = (x: number, z: number) => { distance: number; index: number };

function buildTrailIndex(points: readonly Vector3[]): TrailIndex {
  const key = (bx: number, bz: number) => (bx + 500) * 1000 + (bz + 500);
  const buckets = new Map<number, number[]>();
  points.forEach((p, i) => {
    const k = key(Math.floor(p.x / BUCKET), Math.floor(p.z / BUCKET));
    buckets.set(k, [...(buckets.get(k) ?? []), i]);
  });
  return (x, z) => {
    const bx = Math.floor(x / BUCKET);
    const bz = Math.floor(z / BUCKET);
    let best = Infinity;
    let index = -1;
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        for (const i of buckets.get(key(bx + dx, bz + dz)) ?? []) {
          const d = (points[i].x - x) ** 2 + (points[i].z - z) ** 2;
          if (d < best) {
            best = d;
            index = i;
          }
        }
      }
    }
    return { distance: Math.sqrt(best), index };
  };
}

export type TerrainData = {
  /** Heights on a GRID x GRID lattice, row-major by z then x. */
  readonly heights: Float32Array;
  readonly maxHeight: number;
  readonly grid: number;
  readonly cell: number;
  /** Height on the rendered triangle surface at (x, z). */
  readonly heightAt: (x: number, z: number) => number;
  /** Horizontal distance from (x, z) to the trail centre line (Infinity if far). */
  readonly trailDistance: (x: number, z: number) => number;
  readonly trail: CatmullRomCurve3;
  readonly noise: NoiseFunction2D;
  readonly random: () => number;
};

function surfaceSampler(heights: Float32Array): (x: number, z: number) => number {
  return (x, z) => {
    const fx = Math.min(TERRAIN_SEGMENTS - 1e-6, Math.max(0, (x + HALF) / CELL));
    const fz = Math.min(TERRAIN_SEGMENTS - 1e-6, Math.max(0, (z + HALF) / CELL));
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const u = fx - ix;
    const v = fz - iz;
    const a = heights[iz * GRID + ix];
    const b = heights[(iz + 1) * GRID + ix];
    const c = heights[iz * GRID + ix + 1];
    const d = heights[(iz + 1) * GRID + ix + 1];
    // Same diagonal (b to c) as the mesh triangles.
    return u + v <= 1 ? a + u * (c - a) + v * (b - a) : d + (1 - u) * (b - d) + (1 - v) * (c - d);
  };
}

export function buildTerrain(): TerrainData {
  const random = seededRandom(SEED);
  const noise = createNoise2D(random);

  const control = trailControlPoints().map((p) => new Vector3(p.x, baseHeight(noise, p.x, p.z), p.z));
  const flatCurve = new CatmullRomCurve3(control, false, "centripetal");
  flatCurve.arcLengthDivisions = 2000;
  const samples = flatCurve
    .getSpacedPoints(TRAIL_SAMPLES)
    .map((p) => new Vector3(p.x, baseHeight(noise, p.x, p.z), p.z));
  const nearest = buildTrailIndex(samples);

  const heights = new Float32Array(GRID * GRID);
  let maxHeight = 0;
  for (let iz = 0; iz < GRID; iz += 1) {
    for (let ix = 0; ix < GRID; ix += 1) {
      const x = -HALF + ix * CELL;
      const z = -HALF + iz * CELL;
      const raw = baseHeight(noise, x, z);
      const hit = nearest(x, z);
      const flatten =
        hit.index < 0
          ? 0
          : 1 - smoothstep(TRAIL_FLAT_HALF_WIDTH, TRAIL_FLAT_HALF_WIDTH + TRAIL_FLAT_FALLOFF, hit.distance);
      const h = hit.index < 0 ? raw : raw + (samples[hit.index].y - raw) * flatten;
      heights[iz * GRID + ix] = h;
      maxHeight = Math.max(maxHeight, h);
    }
  }
  const heightAt = surfaceSampler(heights);

  // The walking curve follows the flattened surface.
  const trail = new CatmullRomCurve3(
    samples.filter((_, i) => i % 6 === 0 || i === samples.length - 1).map((p) => new Vector3(p.x, heightAt(p.x, p.z), p.z)),
    false,
    "centripetal",
  );
  trail.arcLengthDivisions = 3000;

  return {
    heights,
    maxHeight,
    grid: GRID,
    cell: CELL,
    heightAt,
    trailDistance: (x, z) => nearest(x, z).distance,
    trail,
    noise,
    random,
  };
}

export const TERRAIN_HALF = HALF;
