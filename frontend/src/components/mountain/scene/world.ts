// Builds the static scene objects once: terrain, trail strip, instanced trees,
// rocks and clouds, the far ground and the two lights. No textures, no models.

import {
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  Vector3,
  type Material,
} from "three";

import { SCENE_COLORS } from "../config";

import { cameraPose, hikerPosition, trailParam } from "./stage";
import { TERRAIN_HALF, TERRAIN_SEGMENTS, smoothstep, type TerrainData } from "./terrain-data";

const TREE_COUNT = 260;
const ROCK_COUNT = 70;
const CLOUDS = 7;
const BLOBS_PER_CLOUD = 4;
const TRAIL_HALF_WIDTH = 0.6;
const TRAIL_LIFT = 0.12;

export type World = {
  readonly group: Group;
  readonly clouds: Group;
  readonly sun: DirectionalLight;
  readonly hemisphere: HemisphereLight;
  readonly dispose: () => void;
};

function terrainMesh(terrain: TerrainData): Mesh {
  const { grid, cell, heights, maxHeight, noise } = terrain;
  const positions = new Float32Array(grid * grid * 3);
  const colors = new Float32Array(grid * grid * 3);
  const lowland = new Color(SCENE_COLORS.lowland);
  const forest = new Color(SCENE_COLORS.forest);
  const rock = new Color(SCENE_COLORS.rock);
  const snow = new Color(SCENE_COLORS.snow);
  const c = new Color();

  for (let iz = 0; iz < grid; iz += 1) {
    for (let ix = 0; ix < grid; ix += 1) {
      const i = iz * grid + ix;
      const x = -TERRAIN_HALF + ix * cell;
      const z = -TERRAIN_HALF + iz * cell;
      const h = heights[i];
      const gx = (heights[iz * grid + Math.min(grid - 1, ix + 1)] - heights[iz * grid + Math.max(0, ix - 1)]) / (2 * cell);
      const gz = (heights[Math.min(grid - 1, iz + 1) * grid + ix] - heights[Math.max(0, iz - 1) * grid + ix]) / (2 * cell);
      const steep = Math.hypot(gx, gz);
      const a = h / maxHeight + noise(x * 0.07, z * 0.07) * 0.035;

      c.copy(lowland).lerp(forest, smoothstep(0.12, 0.2, a));
      c.lerp(rock, Math.max(smoothstep(0.5, 0.58, a), smoothstep(1.1, 1.6, steep) * smoothstep(0.25, 0.35, a)));
      c.lerp(snow, smoothstep(0.8, 0.87, a));

      positions.set([x, h, z], i * 3);
      colors.set([c.r, c.g, c.b], i * 3);
    }
  }

  const indices = new Uint16Array(TERRAIN_SEGMENTS * TERRAIN_SEGMENTS * 6);
  let k = 0;
  for (let iz = 0; iz < TERRAIN_SEGMENTS; iz += 1) {
    for (let ix = 0; ix < TERRAIN_SEGMENTS; ix += 1) {
      const a = iz * grid + ix;
      const b = (iz + 1) * grid + ix;
      const cc = iz * grid + ix + 1;
      const d = (iz + 1) * grid + ix + 1;
      indices.set([a, b, cc, cc, b, d], k);
      k += 6;
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  return new Mesh(geometry, new MeshLambertMaterial({ vertexColors: true, flatShading: true }));
}

function trailStrip(terrain: TerrainData): Mesh {
  const points = terrain.trail.getSpacedPoints(900);
  const positions = new Float32Array(points.length * 2 * 3);
  const indices: number[] = [];
  points.forEach((p, i) => {
    const next = points[Math.min(points.length - 1, i + 1)];
    const prev = points[Math.max(0, i - 1)];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    const nx = (-tz / len) * TRAIL_HALF_WIDTH;
    const nz = (tx / len) * TRAIL_HALF_WIDTH;
    const lx = p.x + nx;
    const lz = p.z + nz;
    const rx = p.x - nx;
    const rz = p.z - nz;
    positions.set([lx, terrain.heightAt(lx, lz) + TRAIL_LIFT, lz, rx, terrain.heightAt(rx, rz) + TRAIL_LIFT, rz], i * 6);
    if (i < points.length - 1) {
      const l = i * 2;
      indices.push(l, l + 1, l + 2, l + 2, l + 1, l + 3);
    }
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material = new MeshLambertMaterial({
    color: SCENE_COLORS.trail,
    side: DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  return new Mesh(geometry, material);
}

/** Points the camera passes and looks through, so trees never block the hiker. */
function viewCorridor(terrain: TerrainData): Vector3[] {
  const position = new Vector3();
  const target = new Vector3();
  const hiker = new Vector3();
  return Array.from({ length: 140 }, (_, i) => i / 139).flatMap((p) =>
    [false, true].flatMap((portrait) => {
      cameraPose(terrain, p, { portrait }, position, target);
      hikerPosition(terrain, trailParam(p), hiker);
      return [position.clone(), hiker.clone(), position.clone().lerp(hiker, 0.5)];
    }),
  );
}

function scatter(
  terrain: TerrainData,
  count: number,
  accept: (x: number, z: number, a: number) => boolean,
): Array<{ x: number; z: number; y: number }> {
  const picked: Array<{ x: number; z: number; y: number }> = [];
  for (let tries = 0; tries < count * 80 && picked.length < count; tries += 1) {
    const x = (terrain.random() * 2 - 1) * (TERRAIN_HALF - 14);
    const z = (terrain.random() * 2 - 1) * (TERRAIN_HALF - 14);
    const y = terrain.heightAt(x, z);
    if (accept(x, z, y / terrain.maxHeight)) picked.push({ x, z, y });
  }
  return picked;
}

function instanced(
  geometry: BufferGeometry,
  material: Material,
  items: ReadonlyArray<{ x: number; y: number; z: number }>,
  shape: (dummy: Object3D, index: number) => Color,
): InstancedMesh {
  const mesh = new InstancedMesh(geometry, material, items.length);
  const dummy = new Object3D();
  items.forEach((item, i) => {
    dummy.position.set(item.x, item.y, item.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    const color = shape(dummy, i);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, color);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

function treesAndRocks(terrain: TerrainData): Mesh[] {
  const corridor = viewCorridor(terrain);
  const clearOfView = (x: number, z: number, radius: number) =>
    corridor.every((p) => (p.x - x) ** 2 + (p.z - z) ** 2 > radius * radius);
  const rand = terrain.random;
  const pines = ["#2F5A4B", "#3F6B5B", "#355F50", "#4A765F"].map((h) => new Color(h));
  const stones = ["#A9A59A", "#9C988C", "#B6B2A7"].map((h) => new Color(h));

  const treeSpots = scatter(terrain, TREE_COUNT, (x, z, a) => {
    const band = a > 0.14 && a < 0.52 ? 1 : a > 0.04 && a <= 0.14 ? 0.25 : 0;
    return rand() < band && terrain.trailDistance(x, z) > 4.5 && clearOfView(x, z, 3.2);
  });
  const coneGeometry = new ConeGeometry(1, 1, 6).translate(0, 0.5, 0);
  const trees = instanced(coneGeometry, new MeshLambertMaterial({ flatShading: true }), treeSpots, (d, i) => {
    const r = 0.9 + rand() * 0.6;
    d.position.y -= 0.3;
    d.rotation.y = rand() * Math.PI;
    d.scale.set(r, 3.2 + rand() * 2.6, r);
    return pines[i % pines.length];
  });

  const rockSpots = scatter(terrain, ROCK_COUNT, (x, z, a) =>
    a > 0.5 && a < 0.92 && terrain.trailDistance(x, z) > 3 && clearOfView(x, z, 2.5),
  );
  const rockGeometry = new IcosahedronGeometry(1, 0);
  const rocks = instanced(rockGeometry, new MeshLambertMaterial({ flatShading: true }), rockSpots, (d, i) => {
    const s = 0.6 + rand() * 1.4;
    d.scale.set(s * (0.8 + rand() * 0.6), s * (0.45 + rand() * 0.4), s * (0.8 + rand() * 0.6));
    d.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
    d.position.y -= d.scale.y * 0.35;
    return stones[i % stones.length];
  });
  return [trees, rocks];
}

function cloudLayer(terrain: TerrainData): Group {
  const rand = terrain.random;
  const level = terrain.maxHeight * 0.68;
  const spots = Array.from({ length: CLOUDS }, (_, c) => {
    const angle = (c / CLOUDS) * Math.PI * 2 + rand() * 0.5;
    const radius = 50 + rand() * 36;
    return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, y: level + rand() * 4 };
  }).flatMap((cloud) =>
    Array.from({ length: BLOBS_PER_CLOUD }, (_, b) => ({
      x: cloud.x + (b - 1.5) * 5 + rand() * 2,
      z: cloud.z + (rand() - 0.5) * 6,
      y: cloud.y + (b % 2) * 1.2,
    })),
  );
  const white = new Color("#F4F6F5");
  const mesh = instanced(new IcosahedronGeometry(1, 1), new MeshLambertMaterial({ flatShading: true }), spots, (d) => {
    d.scale.set(4.5 + rand() * 3, 2 + rand() * 1.5, 3.5 + rand() * 2.5);
    return white;
  });
  const group = new Group();
  group.add(mesh);
  return group;
}

export function buildWorld(terrain: TerrainData): World {
  const group = new Group();
  const ground = new Mesh(
    new PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2),
    new MeshLambertMaterial({ color: SCENE_COLORS.lowland }),
  );
  ground.position.y = -0.5;

  const clouds = cloudLayer(terrain);
  const hemisphere = new HemisphereLight("#ffffff", "#5E6E5F", 1.5);
  const sun = new DirectionalLight("#ffffff", 2.4);
  group.add(ground, terrainMesh(terrain), trailStrip(terrain), ...treesAndRocks(terrain), clouds, hemisphere, sun, sun.target);

  return {
    group,
    clouds,
    sun,
    hemisphere,
    dispose: () => {
      group.traverse((object) => {
        if (object instanceof Mesh) {
          object.geometry.dispose();
          (Array.isArray(object.material) ? object.material : [object.material]).forEach((m: Material) => m.dispose());
        }
      });
    },
  };
}
