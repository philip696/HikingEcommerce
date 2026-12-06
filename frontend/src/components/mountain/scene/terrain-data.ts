// Procedural mountain: a seeded height field with one dominant peak and a
// north ridge, and a switchback trail flattened into the slope. Pure data, no
// rendering, so the same seed always gives the same mountain.

import { createNoise2D, type NoiseFunction2D } from "simplex-noise";
import { CatmullRomCurve3, Vector3 } from "three";

export const TERRAIN_SIZE = 240;
export const TERRAIN_SEGMENTS = 128;
const GRID = TERRAIN_SEGMENTS + 1;
const CELL = TERRAIN_SIZE / TERRAIN_SEGMENTS;
const HALF = TERRAIN_SIZE / 2;

const SEED = 4271;
const PEAK_HEIGHT = 58;
const MOUNTAIN_RADIUS = 105;

const SWITCHBACKS = 7;
const TRAIL_START = { x: 26, z: 92 };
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

function baseHeight(noise: NoiseFunction2D, x: number, z: number): number {
  const r = Math.hypot(x, z * 0.92);
  const cone = Math.pow(Math.max(0, 1 - r / MOUNTAIN_RADIUS), 1.55);
  const summit = Math.pow(Math.max(0, 1 - r / 22), 2) * 0.12;
  const northRidge =
    Math.exp(-(x * x) / (2 * 13 * 13)) *
    smoothstep(8, -30, z) *
    Math.pow(Math.max(0, 1 + z / MOUNTAIN_RADIUS), 1.3) *
    0.2;
  const mass = cone + summit + northRidge;
  const roughness = 0.045 + 0.09 * mass;
  const height = (mass + fbm(noise, x, z) * roughness) * PEAK_HEIGHT;
  const edge = 1 - smoothstep(HALF - 28, HALF - 2, Math.max(Math.abs(x), Math.abs(z)));
  return Math.max(-0.4, height * edge);
}

/** Turn points of the switchbacks, valley to summit, on the south face. */
function trailControlPoints(): Array<{ x: number; z: number }> {
  const legs = SWITCHBACKS + 1;
  const turns = Array.from({ length: SWITCHBACKS }, (_, i) => {
    const k = i + 1;
    const f = k / legs;
    const halfWidth = 30 + (7 - 30) * f;
    return { x: k % 2 === 1 ? -halfWidth : halfWidth, z: TRAIL_START.z * (1 - f) };
  });
  return [TRAIL_START, ...turns, { x: 0, z: 0 }];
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
