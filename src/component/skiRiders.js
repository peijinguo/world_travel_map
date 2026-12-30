import * as THREE from "three";
import { bake } from "./brickSkiers";

// Toy-block skiers aboard the running lifts: sitting on the chairs with their
// skis on, or inside the gondola cabins. One instanced mesh per outfit.
const OUTFITS = [["#d92b2b", "#1f4fc4", "#f4f6f9"], ["#1f6fd1", "#232a36", "#14161c"], ["#19975c", "#4a3b5c", "#e23b3f"],
  ["#f2a81d", "#232a36", "#f4f6f9"], ["#e5127d", "#f4f6f9", "#7a4a24"], ["#9b3d96", "#6b7280", "#14161c"]];
const MOST = 360;
const HANG = { pair: -5.9, four: -5.9, quad: -5.9 };

// Sitting, origin on the seat, facing +z.
const sitter = ([shirt, legs, hat], skis) => () => {
  const group = new THREE.Group();
  const add = (geometry, color, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color }));
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  for (const x of [-0.45, 0.45]) {
    add(box(0.75, 0.55, 1.5), legs, x, 0.28, 0.5);
    add(box(0.75, 1.3, 0.6), legs, x, -0.35, 1.3);
    if (skis) add(box(0.34, 0.16, 3.8), "#14161c", x, -1.1, 1.8);
  }
  add(new THREE.CylinderGeometry(0.95, 1.2, 1.55, 4).rotateY(Math.PI / 4).scale(1, 1, 0.6), shirt, 0, 1.3);
  for (const x of [-1, 1]) add(box(0.42, 1.3, 0.5), shirt, x * 1.02, 1.3, 0.25).rotation.x = -0.5;
  add(new THREE.CylinderGeometry(0.68, 0.68, 0.95, 10), "#ffcf1f", 0, 2.55);
  for (const x of [-0.24, 0.24]) add(box(0.16, 0.16, 0.08), "#14161c", x, 2.65, 0.68);
  add(new THREE.SphereGeometry(0.76, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), hat, 0, 2.85);
  return group;
};

// Where people are in one car: [x, y, z, turn] from the point on the cable.
const places = (kind) => {
  if (kind === "gondola") return [[-0.85, -6.75, -0.95, 0], [0.85, -6.75, -0.95, 0], [-0.85, -6.75, 0.95, Math.PI], [0.85, -6.75, 0.95, Math.PI]];
  const across = kind === "pair" ? [-0.82, 0.82] : [-2.25, -0.75, 0.75, 2.25];
  return across.map((x) => [x, HANG[kind], -0.15, 0]);
};

// lifts: [{ kind, cars }] of the running ones. busy: 0 to 1. Returns, for each
// lift, a function that seats its people in car i, given where the car is.
export function addRiders(scene, lifts, { busy, next }) {
  const seats = lifts.reduce((sum, { kind, cars }) => sum + cars * places(kind).length, 0);
  const share = Math.min(0.2 + busy * 0.65, MOST / (seats || 1));
  const counts = new Map();
  const dummy = new THREE.Object3D();
  const aboard = lifts.map(({ kind, cars }) => Array.from({ length: cars }, () => places(kind).flatMap(([x, y, z, turn]) => {
    if (next() > share) return [];
    const outfit = Math.floor(next() * OUTFITS.length);
    const look = `${outfit}-${kind === "gondola" ? "in" : "ski"}`;
    const slot = counts.get(look) ?? 0;
    counts.set(look, slot + 1);
    dummy.position.set(x, y, z);
    dummy.rotation.y = turn;
    dummy.scale.setScalar(kind === "gondola" ? 0.7 : kind === "pair" ? 0.85 : 0.72);
    dummy.updateMatrix();
    return [{ look, slot, local: dummy.matrix.clone() }];
  })));

  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const meshes = new Map([...counts].map(([look, count]) => {
    const [outfit, how] = look.split("-");
    const mesh = new THREE.InstancedMesh(bake(sitter(OUTFITS[outfit], how === "ski")).solid, material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return [look, mesh];
  }));

  const matrix = new THREE.Matrix4();
  return aboard.map((cars) => (i, car) => {
    for (const { look, slot, local } of cars[i] ?? []) {
      const mesh = meshes.get(look);
      mesh.setMatrixAt(slot, matrix.multiplyMatrices(car, local));
      mesh.instanceMatrix.needsUpdate = true;
    }
  });
}
