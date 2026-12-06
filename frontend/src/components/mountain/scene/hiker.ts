// A small low-poly hiker from primitives. Local +z is forward, local -x is the
// hiker's right. Pose is set each frame from walk phase, stride amount and the
// summit arm raise.

import {
  BoxGeometry,
  CapsuleGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshLambertMaterial,
  SphereGeometry,
  type BufferGeometry,
  type Material,
} from "three";

import { SCENE_COLORS } from "../config";

const HIKER_SCALE = 0.8;
const HIP_Y = 0.82;
const SHOULDER_Y = 1.52;
const HEAD_TOP_LOCAL = 2.0;

/** Height of the top of the hiker's head above its feet, in world units. */
export const HIKER_HEAD_TOP = HEAD_TOP_LOCAL * HIKER_SCALE;

export type Hiker = {
  readonly group: Group;
  readonly pose: (phase: number, stride: number, armRaise: number) => void;
  readonly dispose: () => void;
};

export function buildHiker(): Hiker {
  const materials = {
    jacket: new MeshLambertMaterial({ color: SCENE_COLORS.jacket, flatShading: true }),
    pack: new MeshLambertMaterial({ color: SCENE_COLORS.pack, flatShading: true }),
    trousers: new MeshLambertMaterial({ color: "#3A3C35", flatShading: true }),
    skin: new MeshLambertMaterial({ color: "#D8B49A", flatShading: true }),
    pole: new MeshLambertMaterial({ color: "#8A8F8C", flatShading: true }),
  };
  const geometries: BufferGeometry[] = [];
  const mesh = (geometry: BufferGeometry, material: Material, x: number, y: number, z: number) => {
    geometries.push(geometry);
    const m = new Mesh(geometry, material);
    m.position.set(x, y, z);
    return m;
  };

  const body = new Group();
  body.add(
    mesh(new CapsuleGeometry(0.27, 0.36, 3, 8), materials.jacket, 0, 1.2, 0),
    mesh(new SphereGeometry(0.16, 8, 6), materials.skin, 0, 1.84, 0.02),
    mesh(new BoxGeometry(0.44, 0.62, 0.26), materials.pack, 0, 1.26, -0.3),
  );

  const leg = (side: number) => {
    const pivot = new Group();
    pivot.position.set(side * 0.13, HIP_Y, 0);
    pivot.add(
      mesh(new BoxGeometry(0.15, 0.78, 0.17), materials.trousers, 0, -0.39, 0),
      mesh(new BoxGeometry(0.17, 0.1, 0.28), materials.trousers, 0, -0.77, 0.05),
    );
    return pivot;
  };

  const arm = (side: number) => {
    const pivot = new Group();
    pivot.position.set(side * 0.33, SHOULDER_Y, 0);
    const pole = mesh(new CylinderGeometry(0.018, 0.018, 1.25, 5), materials.pole, 0, -1.05, 0.16);
    pole.rotation.x = 0.22;
    pivot.add(mesh(new CylinderGeometry(0.075, 0.065, 0.62, 6), materials.jacket, 0, -0.31, 0), pole);
    return pivot;
  };

  const leftLeg = leg(1);
  const rightLeg = leg(-1);
  const leftArm = arm(1);
  const rightArm = arm(-1);

  const group = new Group();
  group.scale.setScalar(HIKER_SCALE);
  body.add(leftLeg, rightLeg, leftArm, rightArm);
  group.add(body);

  return {
    group,
    pose: (phase, stride, armRaise) => {
      const swing = Math.sin(phase) * stride;
      leftLeg.rotation.x = swing * 0.6;
      rightLeg.rotation.x = -swing * 0.6;
      leftArm.rotation.x = -swing * 0.5;
      rightArm.rotation.x = swing * 0.5 * (1 - armRaise);
      // Raise the right arm (local -x side) up and out at the summit.
      rightArm.rotation.z = -2.7 * armRaise;
      body.position.y = Math.abs(Math.sin(phase)) * 0.05 * stride;
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      Object.values(materials).forEach((m) => m.dispose());
    },
  };
}
